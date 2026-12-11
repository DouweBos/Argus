import type { Session } from "./models";
import type { BranchPullRequest } from "./stackRecognize";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { saveHostArgusConfig } from "../userProjectSettings/store";

vi.mock("@argus/host/bus", () => ({
  addHostEventSink: vi.fn(() => () => undefined),
  emitHostEvent: vi.fn(),
}));
const prs = new Map<string, BranchPullRequest>();
vi.mock("../github/sessionPullRequests", () => ({
  branchPullRequest: (_root: string, branch: string) => prs.get(branch),
  branchPullRequestsVersion: () => prs.size,
  setSessionStackPullRequest: vi.fn(),
  setStackPullRequestBranches: vi.fn(),
}));

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { adoptedStackHolder, readSessionStack, resetSessionStacks } =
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
          ["b", "a", 0, 1],
          ["c", "b", 0, 3],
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

    it("leaves out a copy of a branch kept from before it was rebased", async () => {
      linear();
      git(["branch", "backup/b-old", "b"]);
      git(["checkout", "-q", "b"]);
      git(["commit", "-q", "--amend", "-m", "b-1 amended"]);
      const got = await layers("c");
      expect(got?.map((l) => [l.branch, l.parent])).toEqual([
        ["a", null],
        ["b", "a"],
        ["c", "b"],
      ]);
      expect(got?.at(-1)?.health).toContain("needs_restack");
    });

    it("keeps a layer whose tip another branch was once reset to", async () => {
      linear();
      git(["branch", "testbuild", "main"]);
      git(["branch", "-f", "testbuild", "c"]);
      git(["branch", "-f", "testbuild", "main"]);
      git(["checkout", "-q", "testbuild"]);
      commit("testbuild-1");
      const got = await layers("c");
      expect(got?.find((l) => l.branch === "c")).toMatchObject({
        parent: "b",
        commits: 3,
        health: [],
      });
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

    it("drops a layer whose PR merged at its tip, and its children sit on the trunk", async () => {
      linear();
      prs.set("a", {
        number: 1,
        state: "merged",
        url: "https://x/1",
        base: "main",
        head_sha: git(["rev-parse", "a"]),
      });
      const got = await layers("c");
      expect(got?.map((l) => [l.branch, l.parent, l.health])).toEqual([
        ["b", null, ["parent_merged"]],
        ["c", "b", []],
      ]);
    });

    it("keeps a merged layer that moved on after its PR merged, or is checked out", async () => {
      linear();
      prs.set("a", {
        number: 1,
        state: "merged",
        url: "https://x/1",
        base: "main",
        head_sha: git(["rev-parse", "a~1"]),
      });
      expect((await layers("c"))?.map((l) => l.branch)).toEqual([
        "a",
        "b",
        "c",
      ]);
      resetSessionStacks();
      prs.set("a", {
        number: 1,
        state: "merged",
        url: "https://x/1",
        base: "main",
        head_sha: git(["rev-parse", "a"]),
      });
      expect((await layers("a"))?.map((l) => l.branch)).toEqual([
        "a",
        "b",
        "c",
      ]);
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

  describe("adoptedStackHolder", () => {
    function adopted(branch: string, at: string): Session {
      return {
        id: "adopted",
        kind: "worktree",
        branch,
        description: "",
        path: at,
        repo_root: repo,
        status: "ready",
        base_branch: "main",
      };
    }

    it("finds the session holding the stack a worktree on one of its layers belongs to", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "a", 1);
      const holder = session("b");
      const wt = path.join(tmp, "wt-a");
      git(["worktree", "add", "-q", wt, "a"]);

      await expect(adoptedStackHolder(adopted("a", wt))).resolves.toBe(holder);
    });

    it("finds it for a new branch started from a layer's tip", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "a", 1);
      const holder = session("b");
      const wt = path.join(tmp, "wt-new");
      git(["worktree", "add", "-q", "-b", "0-fix", wt, "b"]);

      await expect(adoptedStackHolder(adopted("0-fix", wt))).resolves.toBe(
        holder,
      );
      expect(
        (await readSessionStack(holder))?.layers.map((l) => l.branch),
      ).toEqual(["a", "b", "0-fix"]);
    });

    it("leaves it on its own when the project keeps stacks apart", async () => {
      makeBranch("a", "main", 1);
      makeBranch("b", "a", 1);
      session("b");
      saveHostArgusConfig(repo, { one_session_per_stack: false });
      const wt = path.join(tmp, "wt-a");
      git(["worktree", "add", "-q", wt, "a"]);

      await expect(adoptedStackHolder(adopted("a", wt))).resolves.toBeNull();
    });
  });
});
