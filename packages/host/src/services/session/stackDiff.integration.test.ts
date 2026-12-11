/** Stack and layer diff ranges against real git: main ← a ← b ← c in one checkout. */

import type { Session } from "./models";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("@argus/host/bus", () => ({
  addHostEventSink: vi.fn(() => () => undefined),
  emitHostEvent: vi.fn(),
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("../github/sessionPullRequests", () => ({
  branchPullRequest: () => undefined,
  branchPullRequestsVersion: () => 0,
  setSessionStackPullRequest: vi.fn(),
  setStackPullRequestBranches: vi.fn(),
}));

const { sessionDiffRange } = await import("../agent/turns");
const { resetSessionStacks } = await import("./stackDetect");

let tmp: string;
let repo: string;

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

function layer(name: string, from: string, file: string): void {
  git(["checkout", "-q", "-b", name, from]);
  fs.writeFileSync(path.join(repo, file), `${name}\n`);
  git(["add", "-A"]);
  git(["commit", "-q", "-m", name]);
}

function checkout(branch: string): string {
  git(["checkout", "-q", branch]);
  const session: Session = {
    id: "s1",
    kind: "worktree",
    branch,
    description: "",
    path: repo,
    repo_root: repo,
    status: "ready",
    base_branch: "main",
  };
  appState.sessions.set(session.id, session);

  return session.id;
}

function diff(from: string, to: string): string {
  return git(["diff", from, to]);
}

describe("branch stack diffs", () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "argus-stack-diff-"));
    repo = path.join(tmp, "repo");
    fs.mkdirSync(repo);
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "t@t"]);
    git(["config", "user.name", "t"]);
    fs.writeFileSync(path.join(repo, "root.txt"), "root\n");
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "root"]);
    layer("a", "main", "a.txt");
    layer("b", "a", "b.txt");
    layer("c", "b", "c.txt");
  });

  afterEach(() => {
    appState.sessions.clear();
    resetSessionStacks();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  describe("stack diff ranges", () => {
    it("spans trunk to the top layer from the middle", async () => {
      const id = checkout("b");
      const range = await sessionDiffRange(id, { kind: "stack" });
      expect(diff(range.from, range.to)).toBe(diff("main", "c"));
    });

    it("diffs one layer against its parent", async () => {
      const id = checkout("c");
      const range = await sessionDiffRange(id, { kind: "layer", branch: "b" });
      expect(diff(range.from, range.to)).toBe(diff("a", "b"));
    });

    it("includes uncommitted work in the checked-out layer", async () => {
      const id = checkout("b");
      fs.writeFileSync(path.join(repo, "b.txt"), "b edited\n");
      const range = await sessionDiffRange(id, { kind: "layer", branch: "b" });
      expect(diff(range.from, range.to)).toContain("+b edited");
    });

    it("refuses a branch outside the stack", async () => {
      const id = checkout("b");
      await expect(
        sessionDiffRange(id, { kind: "layer", branch: "nope" }),
      ).rejects.toMatch(/isn't a layer/);
    });
  });
});
