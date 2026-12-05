/**
 * Real files and git: reclaim removes only what nobody owns, and only what a
 * project declared disposable inside its own worktree folders.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("../simulator/simulatorList", () => ({
  listSimulators: vi.fn(async () => []),
}));

const { diskUsage, reclaimDisk } = await import("./service");
const { acquireSlot, releaseWorktree } =
  await import("../session/worktreePool");
const { isFreeSlot } = await import("../session/worktreePoolStore");

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function write(file: string, body = "x"): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

function age(target: string, hours: number): void {
  const t = (Date.now() - hours * 60 * 60 * 1000) / 1000;
  fs.utimesSync(target, t, t);
}

describe("disk cleanup", { timeout: 30000 }, () => {
  let tmp: string;
  let repo: string;
  let root: string;
  let derived: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "argus-dc-")));
    derived = path.join(tmp, "DerivedData");
    vi.stubEnv("ARGUS_HOME", path.join(tmp, "home"));
    vi.stubEnv("ARGUS_DERIVED_DATA_DIR", derived);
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
    write(path.join(repo, ".gitignore"), "*.profraw\n.argus.json\n");
    write(path.join(repo, "a.txt"));
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "init"]);
    root = path.join(tmp, "home/worktrees/app-argus-worktrees");
    fs.mkdirSync(root, { recursive: true });
    appState.repoRoots.clear();
    appState.repoRoots.add(repo);
    appState.sessions.clear();
    appState.agents.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    appState.repoRoots.clear();
    appState.sessions.clear();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function derivedFor(name: string, workspace: string): string {
    const dir = path.join(derived, name);
    write(path.join(dir, "Build/out.o"));
    execFileSync("plutil", ["-create", "xml1", path.join(dir, "info.plist")]);
    execFileSync("plutil", [
      "-insert",
      "WorkspacePath",
      "-string",
      workspace,
      path.join(dir, "info.plist"),
    ]);

    return dir;
  }

  // DerivedData fixtures are written with macOS plutil.
  it.skipIf(process.platform !== "darwin")(
    "finds and reclaims only unowned output",
    async () => {
      write(
        path.join(repo, ".argus.json"),
        JSON.stringify({ disk_cleanup: { disposable: ["**/*.profraw"] } }),
      );
      const held = await acquireSlot(
        repo,
        root,
        { create: "feat/held", start: "HEAD" },
        new Set(),
      );
      appState.sessions.set("held", {
        id: "held",
        kind: "worktree",
        branch: "feat/held",
        display_name: null,
        description: "",
        path: held,
        repo_root: repo,
        status: "ready",
        base_branch: "main",
      });
      write(path.join(held, "cov/run.profraw"));
      write(path.join(held, "keep.txt"), "untracked work");

      const free = await acquireSlot(
        repo,
        root,
        { create: "feat/free", start: "HEAD" },
        new Set(),
      );
      await releaseWorktree(repo, free);

      const leftover = path.join(root, "slot-09");
      write(path.join(leftover, "junk.o"));
      age(leftover, 2);
      const fresh = path.join(root, "slot-10");
      write(path.join(fresh, "junk.o"));

      const gone = derivedFor(
        "App-gone",
        path.join(root, "slot-07/App.xcodeproj"),
      );
      const live = derivedFor("App-live", held);
      const foreign = derivedFor(
        "Other-x",
        path.join(tmp, "elsewhere/X.xcodeproj"),
      );

      const usage = await diskUsage();
      const count = (c: string) =>
        usage.categories.find((x) => x.category === c)?.count;
      expect(count("free_slots")).toBe(1);
      expect(count("derived_data")).toBe(1);
      expect(count("leftovers")).toBe(1);
      expect(count("disposable")).toBe(1);
      expect(usage.reclaimable_bytes).toBeGreaterThan(0);

      const result = await reclaimDisk("scheduled");
      expect(result.failed).toBe(0);
      expect(fs.existsSync(gone)).toBe(false);
      expect(fs.existsSync(live)).toBe(true);
      expect(fs.existsSync(foreign)).toBe(true);
      expect(fs.existsSync(leftover)).toBe(false);
      expect(fs.existsSync(fresh)).toBe(true);
      expect(fs.existsSync(path.join(held, "cov/run.profraw"))).toBe(false);
      expect(fs.existsSync(path.join(held, "keep.txt"))).toBe(true);
      // Scheduled runs keep released folders warm; only a person empties them.
      expect(isFreeSlot(free)).toBe(true);

      await reclaimDisk("manual", ["free_slots"]);
      expect(fs.existsSync(free)).toBe(false);
    },
  );

  it("leaves a folder alone while an agent works in it", async () => {
    write(
      path.join(repo, ".argus.json"),
      JSON.stringify({ disk_cleanup: { disposable: ["*.profraw"] } }),
    );
    const held = await acquireSlot(
      repo,
      root,
      { create: "feat/busy", start: "HEAD" },
      new Set(),
    );
    appState.sessions.set("busy", {
      id: "busy",
      kind: "worktree",
      branch: "feat/busy",
      display_name: null,
      description: "",
      path: held,
      repo_root: repo,
      status: "ready",
      base_branch: "main",
    });
    appState.agents.set("agent", {
      sessionId: "busy",
      status: "running",
    } as never);
    write(path.join(held, "a.profraw"));
    await reclaimDisk("manual", ["disposable"]);
    expect(fs.existsSync(path.join(held, "a.profraw"))).toBe(true);
  });
});
