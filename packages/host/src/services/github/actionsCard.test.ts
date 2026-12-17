import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  answers: new Map<string, unknown>(),
  error: null as string | null,
  captured: [] as unknown[],
  sessions: new Map<string, { id: string; kind: string; repo_root: string }>(),
  roots: new Map<string, string>(),
}));

vi.mock("./actions", () => ({
  getJson: (_repo: unknown, path: string) => {
    if (fake.error) {
      return Promise.reject(fake.error);
    }

    return Promise.resolve(fake.answers.get(path) ?? {});
  },
}));
vi.mock("../codeHost/repos", () => ({
  repoRootForSlug: (slug: string) =>
    Promise.resolve(fake.roots.get(slug) ?? null),
  repoRefs: (root: string) =>
    Promise.resolve(
      [...fake.roots].flatMap(([path, r]) =>
        r === root ? [{ kind: "github", host: "github.com", path }] : [],
      ),
    ),
}));
vi.mock("../../state", () => ({ appState: { sessions: fake.sessions } }));
vi.mock("./sessionPullRequests", () => ({
  sessionDisplayPullRequest: () => ({
    number: 482,
    state: "open",
    url: "https://github.com/acme/web/pull/482",
  }),
}));
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => fake.captured.push(args),
}));

const {
  jobRow,
  readChecksCard,
  readRunCard,
  resetCardCounts,
  sortRows,
  unavailableOf,
} = await import("./actionsCard");

const step = (number: number, status: string, conclusion: string | null) => ({
  number,
  name: `Step ${number}`,
  status,
  conclusion,
  started_at: null,
  completed_at: null,
});
const job = (id: number, status: string, conclusion: string | null) => ({
  id,
  run_id: 91,
  name: `job ${id}`,
  status,
  conclusion,
  started_at: "2026-12-15T10:00:00Z",
  completed_at: null,
  html_url: `https://github.com/acme/web/actions/runs/91/job/${id}`,
  steps: [
    step(1, "completed", "success"),
    step(2, status, conclusion),
    step(3, "queued", null),
  ],
});

function reset(): void {
  fake.answers.clear();
  fake.error = null;
  fake.captured = [];
  fake.sessions.clear();
  fake.roots.clear();
  resetCardCounts();
}

describe("actions run card", () => {
  beforeEach(reset);

  it("orders failed, running, queued, then finished jobs", () => {
    const rows = sortRows(
      [
        job(1, "completed", "success"),
        job(2, "queued", null),
        job(3, "in_progress", null),
        job(4, "completed", "failure"),
      ].map((j) =>
        jobRow({
          id: j.id,
          runId: 91,
          name: j.name,
          status:
            j.status === "completed"
              ? (j.conclusion as "success")
              : (j.status as "queued"),
          startedAt: null,
          completedAt: null,
          steps: [],
          url: "",
        }),
      ),
    );

    expect(rows.map((r) => r.jobId)).toEqual([4, 3, 2, 1]);
  });

  it("names the running step and the failed one", async () => {
    fake.answers.set("actions/runs/91", {
      id: 91,
      run_number: 1482,
      name: "CI",
      status: "in_progress",
      created_at: "2026-12-15T10:00:00Z",
    });
    fake.answers.set("actions/runs/91/jobs?filter=latest&per_page=100", {
      jobs: [job(1, "in_progress", null), job(2, "completed", "failure")],
    });
    const card = await readRunCard("acme/web", 91, undefined, "message");

    expect(card.run?.number).toBe(1482);
    expect(card.rows.map((r) => [r.jobId, r.step])).toEqual([
      [2, { name: "Step 2", number: 2, count: 3 }],
      [1, { name: "Step 2", number: 2, count: 3 }],
    ]);
    expect(card.sessionId).toBeNull();
  });

  it("opens in the transcript's session when it is in the run's repository", async () => {
    fake.roots.set("acme/web", "/r/web");
    fake.sessions.set("root", {
      id: "root",
      kind: "project_root",
      repo_root: "/r/web",
    });
    fake.sessions.set("s1", {
      id: "s1",
      kind: "worktree",
      repo_root: "/r/web",
    });
    fake.sessions.set("s2", {
      id: "s2",
      kind: "worktree",
      repo_root: "/r/api",
    });
    fake.answers.set("actions/runs/91", {
      id: 91,
      name: "CI",
      created_at: "x",
    });

    expect((await readRunCard("acme/web", 91, "s1", "message")).sessionId).toBe(
      "s1",
    );
    expect((await readRunCard("acme/web", 91, "s2", "message")).sessionId).toBe(
      "root",
    );
  });

  it("reads the session's repository for a watched run", async () => {
    fake.roots.set("acme/web", "/r/web");
    fake.sessions.set("s1", {
      id: "s1",
      kind: "worktree",
      repo_root: "/r/web",
    });
    fake.answers.set("actions/runs/91", {
      id: 91,
      name: "CI",
      created_at: "x",
    });

    expect((await readRunCard(undefined, 91, "s1", "tool_call")).repo).toBe(
      "acme/web",
    );
  });

  it.each([
    ["gh CLI is not installed. Install it", "no_gh"],
    ["Not authenticated with GitHub. Run `gh auth login`", "no_gh"],
    ["HTTP 404: Not Found (https://api.github.com/…)", "not_found"],
    ["API rate limit exceeded for user (HTTP 403)", "rate_limited"],
    ["socket hang up", null],
  ])("reads %s as %s", (error, want) => {
    expect(unavailableOf(error)).toBe(want);
  });

  it("says why it can't read the run and counts the read once", async () => {
    fake.error = "HTTP 404: Not Found";
    const card = await readRunCard("acme/web", 91, undefined, "message");
    await readRunCard("acme/web", 91, undefined, "message");

    expect(card.unavailable).toBe("not_found");
    expect(fake.captured).toEqual([
      [
        "ci_card_read",
        { kind: "run", source: "message", outcome: "not_found" },
      ],
    ]);
  });

  it("throws other failures, so the card keeps its last state", async () => {
    fake.error = "socket hang up";

    await expect(
      readRunCard("acme/web", 91, undefined, "message"),
    ).rejects.toBe("socket hang up");
  });
});

describe("pull request checks card", () => {
  beforeEach(reset);

  it("reads Actions checks through their jobs and keeps other checks and statuses", async () => {
    fake.answers.set("pulls/482", { head: { sha: "abc" } });
    fake.answers.set("commits/abc/check-runs?per_page=100", {
      check_runs: [
        {
          id: 1,
          name: "job 1",
          status: "in_progress",
          app: { slug: "github-actions" },
          details_url: "https://github.com/acme/web/actions/runs/91/job/1",
        },
        {
          id: 9,
          name: "Preview",
          status: "completed",
          conclusion: "success",
          app: { slug: "vercel" },
          details_url: "https://vercel.example/preview",
          output: { title: "Deployed" },
        },
      ],
    });
    fake.answers.set("commits/abc/status?per_page=100", {
      statuses: [{ context: "license", state: "failure", description: "No" }],
    });
    fake.answers.set("actions/runs/91/jobs?filter=latest&per_page=100", {
      jobs: [job(1, "in_progress", null)],
    });
    fake.answers.set("actions/runs?head_sha=abc&per_page=100", {
      workflow_runs: [{ id: 91, name: "Run tests", event: "pull_request" }],
    });
    const card = await readChecksCard("acme/web", 482, undefined, "message");

    expect(card.headSha).toBe("abc");
    expect(
      card.rows.map((r) => [r.name, r.status, r.runId, r.step?.number ?? null]),
    ).toEqual([
      ["license", "failure", null, null],
      ["job 1", "in_progress", 91, 2],
      ["Preview", "success", null, null],
    ]);
    expect(card.rows[2]!.url).toBe("https://vercel.example/preview");
    expect(card.rows.map((r) => [r.workflow, r.event])).toEqual([
      [null, null],
      ["Run tests", "pull_request"],
      [null, null],
    ]);
  });

  it("finds the session branch's pull request for a bare gh pr checks --watch", async () => {
    fake.answers.set("pulls/482", { head: { sha: "abc" } });
    const card = await readChecksCard(undefined, undefined, "s1", "tool_call");

    expect([card.repo, card.number]).toEqual(["acme/web", 482]);
  });
});
