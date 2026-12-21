import { MethodParams } from "@argus/remote-protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[][]);
vi.mock("node:child_process", () => ({
  execFile: (
    _cmd: string,
    args: string[],
    _opts: unknown,
    cb: (err: Error | null, out: { stdout: string }) => void,
  ) => {
    calls.push(args);
    cb(null, { stdout: "{}" });
  },
}));

const { fetchGithubExtras } = await import("./prExtras");
const { getPullRequestDetail } = await import("./prDetail");

/** The value each `-F` (typed, `@file`-reading) field was given. */
function typedFields(args: string[]): string[] {
  return args.flatMap((a, i) => (args[i - 1] === "-F" ? [a] : []));
}

describe("gh api fields from a caller", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("passes owner and repo as raw strings, never as -F", async () => {
    await fetchGithubExtras("@/etc/passwd", "@-", "main", [1]);
    await getPullRequestDetail("@/etc/passwd", "@-", 1).catch(() => {});

    expect(calls.length).toBeGreaterThan(0);
    for (const args of calls) {
      for (const field of typedFields(args)) {
        expect(field).not.toMatch(/^(owner|repo)=/);
      }
    }
  });
});

describe("repo slugs in remote params", () => {
  const parse = (repo: string) =>
    MethodParams["github.pull_request"].safeParse({ repo, number: 1 }).success;

  it.each(["octo-org/my.repo_1", "group/sub/project", "a/.github"])(
    "accepts %j",
    (repo) => {
      expect(parse(repo)).toBe(true);
    },
  );

  it.each(["@/etc/passwd", "a/@-", "../..", "a/..", "a/../b", "./a", "a", ""])(
    "rejects %j",
    (repo) => {
      expect(parse(repo)).toBe(false);
    },
  );
});

describe("repo slugs in actions params", () => {
  it("still takes exactly owner/repo", () => {
    const parse = (repo: string) =>
      MethodParams["actions.run_card"].safeParse({
        repo,
        run_id: 1,
        source: "message",
      }).success;

    expect(parse("a/b")).toBe(true);
    expect(parse("a/b/c")).toBe(false);
    expect(parse("a/..")).toBe(false);
  });
});
