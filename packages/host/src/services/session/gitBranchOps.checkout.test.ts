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
vi.mock("./watcher", () => ({
  computeSessionDiffStats: vi.fn(() => Promise.resolve({})),
}));
const stackLayers = vi.hoisted(() => ({ branches: [] as string[] }));
vi.mock("./stackDetect", () => ({
  readSessionStack: vi.fn(() =>
    Promise.resolve(
      stackLayers.branches.length
        ? { layers: stackLayers.branches.map((branch) => ({ branch })) }
        : null,
    ),
  ),
}));

const { gitCheckout, gitDiscardAndCheckout, gitStashAndCheckout } =
  await import("./gitBranchOps");

let tmp: string;
let repo: string;
let tree: string;

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function commitFile(cwd: string, file: string, content: string) {
  fs.writeFileSync(path.join(cwd, file), content);
  git(cwd, ["add", "-A"]);
  git(cwd, ["commit", "-q", "-m", file]);
}

function addSession(id: string, kind: Session["kind"], at: string) {
  appState.sessions.set(id, {
    id,
    kind,
    branch: git(at, ["rev-parse", "--abbrev-ref", "HEAD"]),
    description: "",
    path: at,
    repo_root: repo,
    status: "ready",
    base_branch: "main",
  });
}

describe("checkout in a worktree session", () => {
  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "argus-co-")));
    repo = path.join(tmp, "repo");
    tree = path.join(tmp, "tree");
    fs.mkdirSync(repo);
    git(repo, ["init", "-q", "-b", "main"]);
    git(repo, ["config", "user.email", "t@t"]);
    git(repo, ["config", "user.name", "t"]);
    commitFile(repo, "root.txt", "root");
    git(repo, ["branch", "stack/one"]);
    git(repo, ["checkout", "-q", "-b", "stack/two"]);
    commitFile(repo, "two.txt", "two");
    git(repo, ["checkout", "-q", "main"]);
    git(repo, ["branch", "other"]);
    git(repo, ["worktree", "add", "-q", tree, "stack/one"]);
    addSession("root", "project_root", repo);
    addSession("wt", "worktree", tree);
    stackLayers.branches = ["stack/one", "stack/two"];
  });

  afterEach(() => {
    appState.sessions.clear();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("switches to another layer of its stack and updates the session", async () => {
    await gitCheckout("wt", { branch: "stack/two" });
    expect(git(tree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("stack/two");
    expect(appState.sessions.get("wt")?.branch).toBe("stack/two");
  });

  it("refuses a branch outside its stack", async () => {
    await expect(gitCheckout("wt", { branch: "other" })).rejects.toThrow(
      /only available on the project root/,
    );
  });

  it("refuses a layer another worktree has out, before discarding anything", async () => {
    fs.writeFileSync(path.join(tree, "keep.txt"), "mine");
    stackLayers.branches = ["main", "stack/one"];
    await expect(
      gitDiscardAndCheckout("wt", { branch: "main" }),
    ).rejects.toThrow(/main is already checked out in another worktree/);
    expect(fs.existsSync(path.join(tree, "keep.txt"))).toBe(true);
  });

  it("discards untracked files the target branch tracks", async () => {
    fs.writeFileSync(path.join(tree, "two.txt"), "untracked");
    fs.writeFileSync(path.join(tree, "root.txt"), "edited");
    await expect(gitCheckout("wt", { branch: "stack/two" })).rejects.toThrow(
      /uncommitted changes/,
    );
    await gitDiscardAndCheckout("wt", { branch: "stack/two" });
    expect(git(tree, ["status", "--porcelain"])).toBe("");
    expect(fs.readFileSync(path.join(tree, "two.txt"), "utf8")).toBe("two");
    expect(appState.sessions.get("wt")?.branch).toBe("stack/two");
  });

  it("keeps ignored files when discarding", async () => {
    fs.writeFileSync(path.join(tree, ".gitignore"), "node_modules\n");
    git(tree, ["add", ".gitignore"]);
    git(tree, ["commit", "-q", "-m", "ignore"]);
    fs.mkdirSync(path.join(tree, "node_modules"));
    fs.writeFileSync(path.join(tree, "node_modules", "dep.js"), "");
    fs.writeFileSync(path.join(tree, "scratch.txt"), "");
    await gitDiscardAndCheckout("wt", { branch: "stack/two" });
    expect(fs.existsSync(path.join(tree, "node_modules", "dep.js"))).toBe(true);
    expect(fs.existsSync(path.join(tree, "scratch.txt"))).toBe(false);
  });

  it("stashes untracked files across a layer switch", async () => {
    fs.writeFileSync(path.join(tree, "notes.txt"), "wip");
    await gitStashAndCheckout("wt", { branch: "stack/two" });
    expect(appState.sessions.get("wt")?.branch).toBe("stack/two");
    expect(fs.readFileSync(path.join(tree, "notes.txt"), "utf8")).toBe("wip");
  });

  it("still checks out any branch in the project root", async () => {
    await gitCheckout("root", { branch: "other" });
    expect(appState.sessions.get("root")?.branch).toBe("other");
  });
});
