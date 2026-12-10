/**
 * Real git: a released folder keeps nothing but the declared caches, and the
 * next session gets it back on its own branch.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveHostArgusConfig } from "../userProjectSettings/store";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { acquireSlot, excessFreeSlots, releaseWorktree } =
  await import("./worktreePool");
const { freeSlotsFor, isFreeSlot } = await import("./worktreePoolStore");
const { worktreeGitDir } = await import("./worktreeScrub");

let tmp: string;
let repo: string;
let root: string;

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function write(dir: string, rel: string, body = "x"): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), body);
}

function files(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => !f.split(path.sep).includes(".git") && f !== ".git")
    .filter((f) => fs.lstatSync(path.join(dir, f)).isFile())
    .map((f) => f.split(path.sep).join("/"))
    .sort();
}

function setPool(config: unknown): void {
  saveHostArgusConfig(repo, { worktree_pool: config });
}

function setApp(settings: unknown): void {
  write(
    path.join(tmp, "home"),
    "app-settings.json",
    JSON.stringify({ version: 1, settings }),
  );
}

function dirty(slot: string): void {
  write(slot, "src/a.txt", "changed");
  write(slot, "notes.md", "untracked");
  write(slot, ".env", "SECRET=1");
  write(slot, "debug.log", "log");
  write(slot, "build/out.o", "obj");
  write(slot, "node_modules/dep/index.js", "dep");
  write(slot, "pkg/node_modules/x.js", "nested");
  write(slot, "node_modules.txt", "untracked, not ignored");
  git(slot, ["add", "notes.md"]);
}

describe("worktree pool", { timeout: 30000 }, () => {
  beforeEach(() => {
    tmp = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "argus-pool-")),
    );
    vi.stubEnv("ARGUS_HOME", path.join(tmp, "home"));
    for (const [k, v] of Object.entries({
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
    })) {
      vi.stubEnv(k, v);
    }
    repo = path.join(tmp, "app");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, ["init", "-q", "-b", "main", "."]);
    write(repo, ".gitignore", "node_modules\n.env\nbuild/\n*.log\n");
    write(repo, "src/a.txt", "a");
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "init"]);
    root = path.join(tmp, "home/worktrees/app-argus-worktrees");
    fs.mkdirSync(root, { recursive: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("keeps only the declared ignored caches across sessions", async () => {
    setPool({ keep: ["node_modules"] });
    const claims = new Set<string>();
    const first = await acquireSlot(
      repo,
      root,
      { create: "feat/one", start: "HEAD" },
      claims,
    );
    expect(path.basename(first)).toBe("slot-01");
    expect(claims.has(first)).toBe(true);
    dirty(first);

    await expect(releaseWorktree(repo, first)).resolves.toBe("pooled");
    expect(isFreeSlot(first)).toBe(true);
    expect(git(first, ["status", "--porcelain"])).toBe("");
    expect(files(first)).toEqual([
      ".gitignore",
      "node_modules/dep/index.js",
      "pkg/node_modules/x.js",
      "src/a.txt",
    ]);
    expect(fs.readFileSync(path.join(first, "src/a.txt"), "utf8")).toBe("a");
    expect(() => git(first, ["symbolic-ref", "-q", "HEAD"])).toThrow();
    expect(fs.existsSync(path.join(worktreeGitDir(first)!, "logs/HEAD"))).toBe(
      false,
    );

    const second = await acquireSlot(
      repo,
      root,
      { create: "feat/two", start: "main" },
      new Set(),
    );
    expect(second).toBe(first);
    expect(isFreeSlot(first)).toBe(false);
    expect(git(second, ["branch", "--show-current"])).toBe("feat/two");
    expect(git(second, ["log", "-1", "--format=%s"])).toBe("init");
  });

  it("keeps nothing ignored by default", async () => {
    const slot = await acquireSlot(
      repo,
      root,
      { create: "feat/one", start: "HEAD" },
      new Set(),
    );
    dirty(slot);
    await releaseWorktree(repo, slot);
    expect(files(slot)).toEqual([".gitignore", "src/a.txt"]);
  });

  it("removes the folder when the pool is off", async () => {
    setApp({ worktree_pool_max_free: 0 });
    const slot = await acquireSlot(
      repo,
      root,
      { create: "feat/one", start: "HEAD" },
      new Set(),
    );
    await expect(releaseWorktree(repo, slot)).resolves.toBe("removed");
    expect(fs.existsSync(slot)).toBe(false);
  });

  it("honours a project that opts out", async () => {
    setPool({ enabled: false });
    const slot = await acquireSlot(
      repo,
      root,
      { create: "feat/one", start: "HEAD" },
      new Set(),
    );
    await expect(releaseWorktree(repo, slot)).resolves.toBe("removed");
  });

  it("moves a branch-named worktree into a slot", async () => {
    const legacy = path.join(root, "feat_old");
    git(repo, ["worktree", "add", "-q", "-b", "feat/old", legacy, "main"]);
    write(legacy, ".env", "SECRET=1");
    await expect(releaseWorktree(repo, legacy)).resolves.toBe("migrated");
    expect(fs.existsSync(legacy)).toBe(false);
    const [slot] = freeSlotsFor(repo);
    expect(path.basename(slot.path)).toBe("slot-01");
    expect(files(slot.path)).toEqual([".gitignore", "src/a.txt"]);
  });

  it("puts the slot back when the branch is checked out elsewhere", async () => {
    const slot = await acquireSlot(
      repo,
      root,
      { create: "feat/one", start: "HEAD" },
      new Set(),
    );
    await releaseWorktree(repo, slot);
    const claims = new Set<string>();
    await expect(
      acquireSlot(repo, root, { start: "main" }, claims),
    ).rejects.toBeTruthy();
    expect(isFreeSlot(slot)).toBe(true);
    expect(claims.size).toBe(0);
  });

  it("never pools a folder outside Argus's roots", async () => {
    const outside = path.join(tmp, "elsewhere");
    git(repo, ["worktree", "add", "-q", "-b", "feat/x", outside, "main"]);
    await expect(releaseWorktree(repo, outside)).resolves.toBe("removed");
  });
});

describe("excessFreeSlots", () => {
  const day = 24 * 60 * 60 * 1000;
  const slot = (p: string, released_at: number) => ({
    path: p,
    repo_root: "/r",
    released_at,
  });

  it("drops the oldest past the count and anything past the age", () => {
    const now = 100 * day;
    const out = excessFreeSlots(
      [
        slot("a", now - day),
        slot("b", now - 2 * day),
        slot("c", now - 3 * day),
        slot("d", now - 30 * day),
      ],
      { max_free: 2, idle_days: 14 },
      now,
    );
    expect(out.map((s) => s.path)).toEqual(["c", "d"]);
    expect(
      excessFreeSlots(
        [slot("d", now - 30 * day)],
        { max_free: 4, idle_days: 0 },
        now,
      ),
    ).toEqual([]);
  });
});
