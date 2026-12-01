import type { Session } from "./models";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { pullRequestDiffRange } from "./pullRequestDiff";

const pr = vi.hoisted(() => ({ head: null as string | null, open: true }));

vi.mock("../github/sessionPullRequests", () => ({
  sessionPullRequest: () =>
    pr.open ? { number: 482, state: "draft", url: "u" } : null,
  sessionPullRequestHeadSha: () => pr.head,
}));

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
};

let tmp: string;
let repo: string;

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", env });
}

function commit(name: string): string {
  fs.writeFileSync(path.join(repo, name), `${name}\n`, "utf8");
  git(["add", "-A"]);
  git(["commit", "-qm", name]);

  return git(["rev-parse", "HEAD"]).trim();
}

function changed(range: { from: string; to: string }): string[] {
  return git(["diff", "--name-only", range.from, range.to])
    .split("\n")
    .filter(Boolean);
}

describe("pull request diff range", { timeout: 30_000 }, () => {
  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "argus-pr-")));
    repo = path.join(tmp, "repo");
    fs.mkdirSync(repo);
    git(["init", "-q", "-b", "main", "."]);
    commit("base.txt");
    git(["checkout", "-qb", "feature"]);
    appState.sessions.set("s1", {
      id: "s1",
      kind: "worktree",
      path: repo,
      repo_root: repo,
      branch: "feature",
      base_branch: "main",
    } as Session);
    pr.open = true;
  });

  afterEach(() => {
    appState.sessions.delete("s1");
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("ends at the pushed head, not the worktree", async () => {
    pr.head = commit("pushed.txt");
    const range = await pullRequestDiffRange("s1");
    expect(changed(range)).toEqual(["pushed.txt"]);
    expect(range.moved).toBe(false);

    commit("later.txt");
    fs.writeFileSync(path.join(repo, "wip.txt"), "wip\n", "utf8");
    const moved = await pullRequestDiffRange("s1");
    expect(changed(moved)).toEqual(["pushed.txt"]);
    expect(moved.to).toBe(pr.head);
    expect(moved.moved).toBe(true);
  });

  it("refuses a session without a pull request", async () => {
    pr.open = false;
    await expect(pullRequestDiffRange("s1")).rejects.toBe(
      "This session has no pull request",
    );
  });
});
