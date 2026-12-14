import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Reply {
  stdout?: string;
  stderr?: string;
  code?: number;
  error?: NodeJS.ErrnoException;
}

const fake = vi.hoisted(() => ({
  calls: [] as { args: string[]; stdin: string }[],
  reply: (_args: string[]): Reply => ({ stdout: "{}" }),
  remotes: [] as {
    remote: string;
    ref: { kind: string; host: string; path: string };
  }[],
  captured: [] as unknown[],
}));

vi.mock("@argus/host-kit", () => ({
  spawnCli: (_cmd: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: () => {},
    });
    let stdin = "";
    child.stdin.on("data", (c: Buffer) => (stdin += c.toString()));
    child.stdin.on("finish", () => {
      fake.calls.push({ args, stdin });
      const r = fake.reply(args);
      if (r.error) {
        child.emit("error", r.error);

        return;
      }
      const out = r.stdout ?? "";
      child.stdout.end(
        args.includes("-i") && !out.startsWith("HTTP/")
          ? `HTTP/2.0 200 OK\r\nEtag: "e"\r\n\r\n${out}`
          : out,
      );
      child.stderr.end(r.stderr ?? "");
      setImmediate(() => child.emit("close", r.code ?? 0));
    });

    return child;
  },
}));
vi.mock("../codeHost/repos", () => ({
  remoteRepoRefs: async () => fake.remotes,
}));
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => fake.captured.push(args),
}));

const { resetActionsCache } = await import("./actionsCache");
const actions = {
  ...(await import("./actions")),
  ...(await import("./actionsParse")),
};

const GITHUB = { kind: "github", host: "github.com", path: "o/r" };

describe("github actions", () => {
  beforeEach(() => {
    resetActionsCache();
    fake.calls = [];
    fake.captured = [];
    fake.remotes = [{ remote: "origin", ref: GITHUB }];
    fake.reply = () => ({ stdout: "{}" });
  });

  describe("ciStatus", () => {
    it("folds status and conclusion into one", () => {
      expect(actions.ciStatus("in_progress", null)).toBe("in_progress");
      expect(actions.ciStatus("waiting", null)).toBe("queued");
      expect(actions.ciStatus("completed", "timed_out")).toBe("failure");
      expect(actions.ciStatus("completed", "startup_failure")).toBe("failure");
      expect(actions.ciStatus("completed", "success")).toBe("success");
      expect(actions.ciStatus("completed", "action_required")).toBe("neutral");
    });
  });

  describe("parsers", () => {
    it("reads a run, preferring the display title and triggering actor", () => {
      const run = actions.parseRun({
        id: 9,
        run_number: 12,
        run_attempt: 2,
        name: "CI",
        display_title: "fix: thing",
        workflow_id: 3,
        path: ".github/workflows/ci.yml@refs/heads/main",
        event: "push",
        head_branch: "main",
        head_sha: "abc",
        status: "completed",
        conclusion: "failure",
        actor: { login: "a" },
        triggering_actor: { login: "b" },
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:05:00Z",
        run_started_at: "2026-01-01T00:00:10Z",
        html_url: "https://github.com/o/r/actions/runs/9",
      });
      expect(run).toMatchObject({
        id: 9,
        number: 12,
        attempt: 2,
        title: "fix: thing",
        workflowName: "CI",
        workflowPath: ".github/workflows/ci.yml",
        status: "failure",
        actor: "b",
        branch: "main",
      });
      expect(actions.parseRun({})).toBeNull();
    });

    it("sorts a job's steps and drops `.github` annotation paths", () => {
      const job = actions.parseJob({
        id: 1,
        run_id: 9,
        name: "test",
        status: "in_progress",
        steps: [
          { number: 2, name: "b", status: "queued" },
          { number: 1, name: "a", status: "completed", conclusion: "success" },
        ],
      });
      expect(job?.steps.map((s) => s.name)).toEqual(["a", "b"]);
      expect(
        actions.parseAnnotation({
          message: "x",
          path: ".github",
          start_line: 3,
          annotation_level: "warning",
        }),
      ).toEqual({
        level: "warning",
        title: null,
        message: "x",
        path: null,
        line: null,
      });
    });
  });

  describe("runsPath", () => {
    it("puts the workflow in the path and the rest in the query", () => {
      expect(
        actions.runsPath({
          workflowId: 5,
          branch: "feat/a+b",
          status: "in_progress",
          event: "push",
          limit: 20,
          page: 2,
        }),
      ).toBe(
        "actions/workflows/5/runs?per_page=20&branch=feat%2Fa%2Bb&status=in_progress&event=push&page=2",
      );
      expect(actions.runsPath({ limit: 30, page: 1 })).toBe(
        "actions/runs?per_page=30",
      );
    });
  });

  describe("gh calls", () => {
    it("throws a clear error for a repo not on GitHub", async () => {
      fake.remotes = [
        {
          remote: "origin",
          ref: { kind: "gitlab", host: "gitlab.com", path: "g/p" },
        },
      ];
      await expect(actions.listCiWorkflows("/r")).rejects.toMatch(
        /no GitHub remote/,
      );
    });

    it("explains a missing gh", async () => {
      fake.reply = () => ({
        error: Object.assign(new Error("spawn gh ENOENT"), { code: "ENOENT" }),
      });
      await expect(actions.listCiWorkflows("/r")).rejects.toMatch(
        /not installed/,
      );
    });

    it("lists runs on the repo's host with a total", async () => {
      fake.reply = () => ({
        stdout: JSON.stringify({
          total_count: 41,
          workflow_runs: [{ id: 1, name: "CI", status: "queued" }],
        }),
      });
      const page = await actions.listCiRuns("/r", { limit: 30, page: 1 });
      expect(page.totalCount).toBe(41);
      expect(page.runs[0]?.status).toBe("queued");
      expect(fake.calls[0]?.args).toEqual([
        "api",
        "--hostname",
        "github.com",
        "--method",
        "GET",
        "-i",
        "repos/o/r/actions/runs?per_page=30",
      ]);
    });

    it("keeps the tail of a long log", async () => {
      const long = `${"x".repeat(actions.MAX_LOG_BYTES)}\nlast line\n`;
      fake.reply = () => ({ stdout: long });
      const log = await actions.getCiJobLog("/r", 7);
      expect(log.truncated).toBe(true);
      expect(log.text).toBe("last line\n");
    });

    it("surfaces GitHub's message and records a failed rerun", async () => {
      fake.reply = () => ({ code: 1, stderr: "gh: Not Found (HTTP 404)\n" });
      await expect(actions.rerunCiRun("/r", 3, true)).rejects.toBe(
        "Not Found (HTTP 404)",
      );
      expect(fake.calls[0]?.args.at(-1)).toBe(
        "repos/o/r/actions/runs/3/rerun-failed-jobs",
      );
      expect(fake.captured).toEqual([
        ["ci_run_acted", { action: "rerun_failed", success: false }],
      ]);
    });

    it("dispatches with the inputs as the JSON body", async () => {
      fake.reply = () => ({ stdout: "" });
      await actions.dispatchCiWorkflow("/r", 4, "main", { level: "2" });
      expect(fake.calls[0]?.args).toContain("--input");
      expect(JSON.parse(fake.calls[0]!.stdin)).toEqual({
        ref: "main",
        inputs: { level: "2" },
      });
      expect(fake.captured).toEqual([
        ["ci_run_acted", { action: "dispatch", success: true }],
      ]);
    });

    it("decodes a workflow file", async () => {
      fake.reply = () => ({
        stdout: JSON.stringify({
          content: Buffer.from("on: push\n").toString("base64"),
        }),
      });
      await expect(
        actions.getCiWorkflowFile("/r", ".github/workflows/ci.yml", "main"),
      ).resolves.toBe("on: push\n");
      expect(fake.calls[0]?.args.at(-1)).toBe(
        "repos/o/r/contents/.github/workflows/ci.yml?ref=main",
      );
    });
  });
  it("refuses an artifact too big for a phone, before downloading it", async () => {
    fake.reply = () => ({
      stdout: JSON.stringify({
        id: 5,
        name: "screenshots",
        size_in_bytes: 20 * 1024 * 1024,
      }),
    });
    await expect(actions.readCiArtifact("/r", 5)).rejects.toMatch(/20 MB/);
    expect(fake.calls).toHaveLength(1);
  });

  it("hands a small artifact back as base64", async () => {
    fake.reply = (args) =>
      args.at(-1)!.endsWith("/zip")
        ? { stdout: "PK" }
        : { stdout: JSON.stringify({ id: 5, name: "logs", size_in_bytes: 2 }) };
    await expect(actions.readCiArtifact("/r", 5)).resolves.toEqual({
      name: "logs.zip",
      data: Buffer.from("PK").toString("base64"),
      size: 2,
    });
  });
  it("answers a second poll from the cache and revalidates with the etag", async () => {
    fake.reply = (args) =>
      args.includes('If-None-Match: "e"')
        ? {
            code: 1,
            stdout: "HTTP/2.0 304 Not Modified\r\n\r\n",
            stderr: "gh: HTTP 304",
          }
        : {
            stdout: JSON.stringify({
              total_count: 1,
              workflow_runs: [{ id: 1 }],
            }),
          };
    const first = await actions.listCiRuns("/r", { limit: 30, page: 1 });
    await actions.listCiRuns("/r", { limit: 30, page: 1 });
    expect(fake.calls).toHaveLength(1);
    vi.useFakeTimers({ now: Date.now() + 10_000, toFake: ["Date"] });
    try {
      await expect(
        actions.listCiRuns("/r", { limit: 30, page: 1 }),
      ).resolves.toEqual(first);
    } finally {
      vi.useRealTimers();
    }
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1]?.args).toContain('If-None-Match: "e"');
  });

  it("reads a fresh run list after a rerun", async () => {
    const runs = () => ({
      stdout: JSON.stringify({ total_count: 0, workflow_runs: [] }),
    });
    fake.reply = runs;
    await actions.listCiRuns("/r", { limit: 30, page: 1 });
    fake.reply = () => ({ stdout: "" });
    await actions.rerunCiRun("/r", 3, false);
    fake.reply = runs;
    await actions.listCiRuns("/r", { limit: 30, page: 1 });
    expect(fake.calls).toHaveLength(3);
  });

  it("parses an included answer's status, etag and rate limit", () => {
    expect(
      actions.parseIncluded(
        'HTTP/2.0 200 OK\r\nEtag: W/"x"\r\nX-Ratelimit-Remaining: 42\r\n\r\n{"a":1}',
      ),
    ).toEqual({ status: 200, etag: 'W/"x"', body: { a: 1 }, remaining: 42 });
  });
});
