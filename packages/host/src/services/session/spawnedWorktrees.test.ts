import type { Session } from "./models";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import {
  claimSpawnedWorktree,
  noteSubagentStarted,
  settleSpawnedWorktrees,
  subagentIdFromResult,
} from "./spawnedWorktrees";

let repo: string;
let previousHome: string | undefined;

const run = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, stdio: "pipe" }).toString();

function session(id: string, p: string, branch: string): Session {
  return {
    id,
    kind: id === "root" ? "project_root" : "worktree",
    branch,
    display_name: id,
    description: "",
    path: p,
    repo_root: repo,
    status: "ready",
    env_index: null,
  } as Session;
}

function subagentWorktree(id: string): Session {
  const p = path.join(repo, ".claude", "worktrees", `agent-${id}`);
  run(repo, "worktree", "add", "-q", "-b", `worktree-agent-${id}`, p);
  const s = session(`child-${id}`, p, `worktree-agent-${id}`);
  appState.sessions.set(s.id, s);

  return s;
}

describe("subagent worktrees", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    process.env.ARGUS_HOME = fs.mkdtempSync(
      path.join(os.tmpdir(), "argus-home-"),
    );
    repo = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "argus-spawn-")),
    );
    run(repo, "init", "-q", "-b", "main");
    run(
      repo,
      "-c",
      "user.email=a@b",
      "-c",
      "user.name=a",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "init",
    );
    appState.sessions.clear();
    appState.sessions.set("root", session("root", repo, "main"));
  });

  afterEach(() => {
    appState.sessions.clear();
    fs.rmSync(repo, { recursive: true, force: true });
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
  });

  it("reads the subagent's id from the Agent tool's result", () => {
    expect(
      subagentIdFromResult(
        "Async agent launched successfully.\nagentId: a2ec3f47962b8c8ba (internal ID - do not mention to user.)",
      ),
    ).toBe("a2ec3f47962b8c8ba");
    expect(subagentIdFromResult("Done.")).toBeNull();
  });

  it("links a worktree to the session whose agent started it, before or after it is adopted", () => {
    const adopted = subagentWorktree("aaaaaa1");
    noteSubagentStarted("root", "aaaaaa1");
    expect(adopted.spawned_by_session_id).toBe("root");

    noteSubagentStarted("root", "bbbbbb2");
    const later = path.join(repo, ".claude", "worktrees", "agent-bbbbbb2");
    expect(claimSpawnedWorktree(later)).toBe("root");
    expect(claimSpawnedWorktree(later)).toBeNull();
  });

  it("deletes the clean ones whose work landed, and keeps the rest on their own", async () => {
    const landed = subagentWorktree("ccccccc");
    const dirty = subagentWorktree("ddddddd");
    const unmerged = subagentWorktree("eeeeeee");
    for (const s of [landed, dirty, unmerged]) {
      s.spawned_by_session_id = "root";
    }
    fs.writeFileSync(path.join(dirty.path, "wip.txt"), "x");
    run(
      unmerged.path,
      "-c",
      "user.email=a@b",
      "-c",
      "user.name=a",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "work",
    );
    const remove = vi.fn(async () => undefined);

    await settleSpawnedWorktrees(
      appState.sessions.get("root")!,
      ["main"],
      remove,
    );

    expect(remove.mock.calls).toEqual([[landed.id]]);
    expect(dirty.spawned_by_session_id).toBeNull();
    expect(unmerged.spawned_by_session_id).toBeNull();
  });
});
