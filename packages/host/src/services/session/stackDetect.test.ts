import type { Session } from "./models";
import type { BranchPullRequest } from "./stackRecognize";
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
const prs = new Map<string, BranchPullRequest>();
vi.mock("../github/sessionPullRequests", () => ({
  branchPullRequest: (_root: string, branch: string) => prs.get(branch),
  branchPullRequestsVersion: () => prs.size,
  setStackPullRequestBranches: vi.fn(),
}));

const linkSpawned = vi.fn();
vi.mock("./spawnedWorktrees", () => ({ linkSpawned }));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { noteAdoptedWorktree, readSessionStack, resetSessionStacks } =
  await import("./stackDetect");

let tmp: string;
let repo: string;

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

function commit(msg: string): string {
  fs.writeFileSync(path.join(repo, `${msg}.txt`), msg);
  git(["add", "-A"]);
  git(["commit", "-q", "-m", msg]);

  return git(["rev-parse", "HEAD"]);
}

function makeBranch(name: string, from: string, commits: number): void {
  git(["checkout", "-q", "-b", name, from]);
  for (let i = 0; i < commits; i++) {
    commit(`${name}-${i}`);
  }
}

function session(current: string): string {
  git(["checkout", "-q", current]);
  const s: Session = {
    id: "s1",
    kind: "worktree",
    branch: current,
    description: "",
    path: repo,
    repo_root: repo,
    status: "ready",
    base_branch: "main",
  };
  appState.sessions.set(s.id, s);

  return s.id;
}

async function layers(current: string) {
  const stack = await readSessionStack(session(current));

  return stack?.layers.map((l) => ({
    branch: l.branch,
    parent: l.parent,
    depth: l.depth,
    commits: l.commit_count,
    health: l.health,
    current: l.is_current,
  }));
}

describe("stack detection", () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "argus-stack-"));
    repo = path.join(tmp, "repo");
    fs.mkdirSync(repo);
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "t@t"]);
    git(["config", "user.name", "t"]);
    git(["config", "core.logAllRefUpdates", "true"]);
    commit("root");
  });

  afterEach(() => {
    linkSpawned.mockClear();
    appState.sessions.clear();
    prs.clear();
    resetSessionStacks();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  describe("readSessionStack", () => {
    function linear() {
      makeBranch("a", "main", 2);
      makeBranch("b", "a", 1);
      makeBranch("c", "b", 3);
    }

    it("sees a linear stack the same from every layer", async () => {
      linear();
      for (const current of ["a", "b", "c"]) {
        const got = await layers(current);
        expect(
          got?.map((l) => [l.branch, l.parent, l.depth, l.commits]),
        ).toEqual([
          ["a", null, 0, 2],
          ["b", "a", 1, 1],
          ["c", "b", 2, 3],
        ]);
        expect(got?.find((l) => l.current)?.branch).toBe(current);
        resetSessionStacks();
      }
    });

    it("gives each layer the parent's tip as its base", async () => {
      linear();
      const stack = await readSessionStack(session("b"));
      expect(stack?.trunk).toBe("main");
      expect(stack?.layers[1].base).toBe(git(["rev-parse", "a"]));
      expect(stack?.layers[0].base).toBe(git(["rev-parse", "main"]));
    });

    it("flags a layer whose parent was rewritten as needing a restack", async () => {
      linear();
      git(["checkout", "-q", "a"]);
      git(["commit", "-q", "--amend", "-m", "a-1 amended"]);
      const got = await layers("b");
      const b = got?.find((l) => l.branch === "b");
      expect(b?.parent).toBe("a");
      expect(b?.health).toContain("needs_restack");
    });

    it("makes a fork into sibling layers", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b1", "a", 1);
      makeBranch("b2", "a", 2);
      const got = await layers("b2");
      expect(got?.map((l) => [l.branch, l.parent, l.depth])).toEqual([
        ["a", null, 0],
        ["b1", "a", 1],
        ["b2", "a", 1],
      ]);
    });

    it("holds a stack together by the PR base chain alone", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "main", 1);
      prs.set("b", {
        number: 2,
        state: "open",
        url: "https://x/2",
        base: "a",
      });
      const got = await layers("b");
      expect(got?.map((l) => [l.branch, l.parent])).toEqual([
        ["a", null],
        ["b", "a"],
      ]);
      expect(got?.[1].health).toContain("needs_restack");
    });

    it("flags a layer whose parent's PR merged", async () => {
      linear();
      prs.set("a", {
        number: 1,
        state: "merged",
        url: "https://x/1",
        base: "main",
        head_sha: git(["rev-parse", "a"]),
      });
      const got = await layers("b");
      expect(got?.find((l) => l.branch === "b")?.health).toEqual([
        "parent_merged",
      ]);
      expect(got?.find((l) => l.branch === "c")?.health).toEqual([]);
    });

    it("puts a branch just created on a layer's tip above it, whatever its name", async () => {
      linear();
      git(["branch", "0-next", "c"]);
      const got = await layers("c");
      expect(got?.map((l) => [l.branch, l.parent, l.commits])).toEqual([
        ["a", null, 2],
        ["b", "a", 1],
        ["c", "b", 3],
        ["0-next", "c", 0],
      ]);
    });

    it("puts a branch checked out fresh from HEAD above the layer it shares a tip with", async () => {
      linear();
      git(["checkout", "-q", "c"]);
      git(["checkout", "-q", "-b", "0-next"]);
      const got = await layers("c");
      expect(got?.at(-1)).toMatchObject({ branch: "0-next", parent: "c" });
      expect(got?.find((l) => l.branch === "c")?.commits).toBe(3);
    });

    it("finds no stack for a branch on its own", async () => {
      makeBranch("solo", "main", 2);
      makeBranch("other", "main", 1);
      await expect(layers("solo")).resolves.toBeUndefined();
    });
  });

  describe("noteAdoptedWorktree", () => {
    it("lists a worktree adopted on a stack layer under the session holding the stack", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "a", 1);
      const holder = session("b");
      const layerPath = path.join(tmp, "wt-a");
      git(["worktree", "add", "-q", layerPath, "a"]);
      appState.sessions.set("adopted", {
        id: "adopted",
        kind: "worktree",
        branch: "a",
        description: "",
        path: layerPath,
        repo_root: repo,
        status: "ready",
        base_branch: "main",
      });
      noteAdoptedWorktree("adopted");
      await readSessionStack("adopted");
      expect(linkSpawned).toHaveBeenCalledWith(
        expect.objectContaining({ id: "adopted" }),
        holder,
      );
    });

    it("links a worktree on a new branch started from a layer's tip", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "a", 1);
      const holder = session("b");
      const wt = path.join(tmp, "wt-new");
      git(["worktree", "add", "-q", "-b", "0-fix", wt, "b"]);
      appState.sessions.set("adopted", {
        id: "adopted",
        kind: "worktree",
        branch: "0-fix",
        description: "",
        path: wt,
        repo_root: repo,
        status: "ready",
        base_branch: "main",
      });
      noteAdoptedWorktree("adopted");
      const stack = await readSessionStack("adopted");
      expect(stack?.layers.map((l) => l.branch)).toEqual(["a", "b", "0-fix"]);
      expect(linkSpawned).toHaveBeenCalledWith(
        expect.objectContaining({ id: "adopted" }),
        holder,
      );
    });
  });
});
