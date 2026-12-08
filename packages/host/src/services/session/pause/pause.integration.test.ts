/**
 * Pausing and resuming against real git and a real remote: a session only
 * pauses with everything pushed, comes back on its branch at the remote's
 * commit, and a crash mid-way leaves it one way or the other.
 */

import type { Session } from "../models";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../../state";

vi.mock("@argus/host/bus", () => ({
  emitHostEvent: vi.fn(),
  addHostEventSink: vi.fn(() => () => undefined),
}));
const capture = vi.hoisted(() => vi.fn());
vi.mock("../../telemetry/telemetry", () => ({ capture }));
vi.mock("../setup", () => ({ runSetupPipeline: vi.fn(async () => {}) }));
vi.mock("../../terminal/multiplexer", () => ({
  createTerminal: () => {
    throw new Error("no pty in tests");
  },
  destroyTerminal: vi.fn(),
  setupShell: () => "/bin/sh",
  SETUP_TERMINAL_TITLE: "Setup",
}));
vi.mock("../../github/sessionPullRequests", () => ({
  withSessionPullRequest: (s: Session) => s,
  sessionPullRequest: () => null,
  sessionPullRequestHeadSha: () => null,
  sessionPullRequestMayHaveChanged: vi.fn(),
}));
vi.mock("../../agent/lifecycle", () => ({ pauseAgent: vi.fn(async () => {}) }));
vi.mock("../../agent/spares", () => ({ discardSpare: vi.fn() }));
vi.mock("../../browser/view", () => ({ browserViewDestroy: vi.fn() }));
vi.mock("../../browser/pool", () => ({
  webBrowserPool: { releaseBrowser: vi.fn(async () => {}) },
}));
vi.mock("../../simulator/pool", () => ({
  simulatorPool: { releaseSimulator: vi.fn(async () => {}) },
}));
vi.mock("../../simulator/agentSimulators", () => ({
  deleteSessionSimulators: vi.fn(async () => 0),
}));
vi.mock("../../lsp/manager", () => ({
  stopLanguageServers: vi.fn(async () => {}),
}));

const { loadMetadata, saveMetadata, getMeta } = await import("../metadata");
const { listSessions, deleteSession } = await import("../manager");
const { pauseRefusals } = await import("./conditions");
const { beginPause, pauseSession } = await import("./pause");
const { resumeSession } = await import("./resume");
const { loadPausedRecords, putPausedRecord } = await import("./store");
const { autoPauseIdleSessions, isIdle } = await import("./autoPause");
const { isFreeSlot } = await import("../worktreePoolStore");

let tmp: string;
let repo: string;
let remote: string;
let slot: string;

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function write(dir: string, rel: string, body = "x"): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), body);
}

function commit(dir: string, rel: string, body: string): void {
  write(dir, rel, body);
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-qm", `edit ${rel}`]);
}

/** A ready session on `feat`, pushed. */
function addSession(): Session {
  slot = path.join(tmp, "home/worktrees/app-argus-worktrees/slot-01");
  git(repo, ["worktree", "add", "-q", "-b", "feat", slot, "main"]);
  commit(slot, "feature.txt", "work");
  git(slot, ["push", "-q", "-u", "origin", "feat"]);
  const session: Session = {
    id: "s1",
    kind: "worktree",
    branch: "feat",
    display_name: "Feature",
    description: "the feature",
    path: slot,
    repo_root: repo,
    status: "ready",
    base_branch: "main",
  };
  appState.sessions.set(session.id, session);
  saveMetadata(
    repo,
    new Map([
      [
        slot,
        {
          id: "s1",
          display_name: "Feature",
          description: "the feature",
          base_branch: "main",
        },
      ],
    ]),
  );

  return session;
}

async function paused(id: string): Promise<Session> {
  await vi.waitFor(
    () => expect(appState.sessions.get(id)?.unavailable_reason).toBe("paused"),
    { timeout: 15000 },
  );

  return appState.sessions.get(id)!;
}

describe("paused sessions (integration)", { timeout: 30000 }, () => {
  beforeEach(() => {
    tmp = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "argus-pause-")),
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
    remote = path.join(tmp, "origin.git");
    git(tmp, ["init", "-q", "--bare", "-b", "main", remote]);
    repo = path.join(tmp, "app");
    fs.mkdirSync(repo);
    git(repo, ["init", "-q", "-b", "main", "."]);
    write(repo, ".gitignore", "node_modules/\n");
    commit(repo, "a.txt", "hi");
    git(repo, ["remote", "add", "origin", remote]);
    git(repo, ["push", "-q", "-u", "origin", "main"]);
    appState.sessions.clear();
    appState.repoRoots.clear();
    appState.agents.clear();
    appState.terminals.clear();
    appState.repoRoots.add(repo);
    capture.mockClear();
  });

  afterEach(() => {
    appState.sessions.clear();
    appState.repoRoots.clear();
    appState.agents.clear();
    appState.terminals.clear();
    vi.unstubAllEnvs();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("refuses with a reason for everything that would be lost", async () => {
    const session = addSession();
    commit(slot, "feature.txt", "more");
    write(slot, "a.txt", "changed");
    write(slot, "new.txt", "untracked");
    write(slot, "node_modules/x.js", "ignored is fine");
    appState.agents.set("a1", {
      agentId: "a1",
      sessionId: "s1",
      status: "running",
      inflightPrompts: 1,
    } as never);

    const reasons = (await pauseRefusals(session, { auto: false })).map(
      (r) => r.reason,
    );

    expect(reasons).toEqual(
      expect.arrayContaining([
        "agent_running",
        "uncommitted",
        "untracked",
        "unpushed",
      ]),
    );
    expect(
      (await pauseSession("s1", "manual")).refusals.find(
        (r) => r.reason === "unpushed",
      )?.message,
    ).toBe("1 commit isn't pushed yet");
  });

  it("refuses a branch that was never pushed, and a running terminal only when automatic", async () => {
    const session = addSession();
    git(slot, ["checkout", "-q", "-b", "local-only"]);
    session.branch = "local-only";
    appState.terminals.set("t1", { sessionId: "s1", exitCode: null } as never);

    expect(
      (await pauseRefusals(session, { auto: false })).map((r) => r.reason),
    ).toEqual(["no_upstream"]);
    expect(
      (await pauseRefusals(session, { auto: true })).map((r) => r.reason),
    ).toEqual(["running", "no_upstream"]);
  });

  it("pauses: the folder goes back to the pool, the session and its name stay, across a restart", async () => {
    addSession();
    write(slot, "node_modules/big.js", "build output");

    await expect(pauseSession("s1", "manual")).resolves.toEqual({
      accepted: true,
      refusals: [],
    });
    const session = await paused("s1");

    expect(session.availability).toBe("unavailable");
    expect(session.paused_at).toEqual(expect.any(Number));
    expect(fs.existsSync(session.path)).toBe(false);
    expect(!fs.existsSync(slot) || isFreeSlot(slot)).toBe(true);
    expect(getMeta(loadMetadata(repo), slot)).toBeUndefined();
    expect(loadPausedRecords(repo)).toEqual([
      expect.objectContaining({ id: "s1", state: "paused", branch: "feat" }),
    ]);

    appState.sessions.clear();
    const listed = await listSessions(repo);
    expect(listed).toEqual([
      expect.objectContaining({
        id: "s1",
        display_name: "Feature",
        branch: "feat",
        unavailable_reason: "paused",
      }),
    ]);
    expect(capture).toHaveBeenCalledWith(
      "session_paused",
      expect.objectContaining({ trigger: "manual", outcome: "paused" }),
    );
  });

  it("resumes on the branch at the remote's newest commit, with the same id", async () => {
    addSession();
    await pauseSession("s1", "manual");
    await paused("s1");
    const other = path.join(tmp, "other");
    git(tmp, ["clone", "-q", "-b", "feat", remote, other]);
    commit(other, "feature.txt", "pushed while paused");
    git(other, ["push", "-q"]);
    const remoteHead = git(other, ["rev-parse", "HEAD"]);

    await resumeSession("s1");
    await vi.waitFor(
      () => expect(appState.sessions.get("s1")?.availability).toBe("available"),
      { timeout: 15000 },
    );
    const session = appState.sessions.get("s1")!;

    expect(git(session.path, ["rev-parse", "HEAD"])).toBe(remoteHead);
    expect(git(session.path, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe(
      "feat",
    );
    expect(git(session.path, ["rev-parse", "--abbrev-ref", "@{u}"])).toBe(
      "origin/feat",
    );
    expect(loadPausedRecords(repo)).toEqual([]);
    const listed = await listSessions(repo);
    expect(listed).toEqual([
      expect.objectContaining({ id: "s1", display_name: "Feature" }),
    ]);
  });

  it("won't resume a branch the remote no longer has", async () => {
    addSession();
    await pauseSession("s1", "manual");
    await paused("s1");
    git(repo, ["push", "-q", "origin", "--delete", "feat"]);

    await expect(resumeSession("s1")).rejects.toMatch(/no longer on origin/);
    expect(appState.sessions.get("s1")?.unavailable_reason).toBe("paused");
  });

  it("deletes a paused session without a folder to remove", async () => {
    addSession();
    await pauseSession("s1", "manual");
    await paused("s1");

    await deleteSession("s1", true);

    expect(appState.sessions.has("s1")).toBe(false);
    expect(loadPausedRecords(repo)).toEqual([]);
    expect(() =>
      git(repo, ["rev-parse", "--verify", "refs/heads/feat"]),
    ).toThrow();
  });

  it("settles a pause a crash cut short before the folder went: still available", async () => {
    addSession();
    putPausedRecord(repo, {
      id: "s1",
      state: "pausing",
      paused_at: 1,
      former_path: slot,
      branch: "feat",
      upstream_remote: "origin",
      upstream_merge: "refs/heads/feat",
      head: git(slot, ["rev-parse", "HEAD"]),
      meta: { id: "s1", display_name: "Feature", description: "" },
    });
    appState.sessions.clear();

    const listed = await listSessions(repo);

    expect(listed).toEqual([
      expect.objectContaining({ id: "s1", availability: "available" }),
    ]);
    expect(loadPausedRecords(repo)).toEqual([]);
  });

  it("settles a pause a crash cut short after the folder went: paused", async () => {
    addSession();
    const head = git(slot, ["rev-parse", "HEAD"]);
    git(repo, ["worktree", "remove", "--force", slot]);
    putPausedRecord(repo, {
      id: "s1",
      state: "pausing",
      paused_at: 1,
      former_path: slot,
      branch: "feat",
      upstream_remote: "origin",
      upstream_merge: "refs/heads/feat",
      head,
      meta: { id: "s1", display_name: "Feature", description: "" },
    });
    appState.sessions.clear();

    await expect(listSessions(repo)).resolves.toEqual([
      expect.objectContaining({ id: "s1", unavailable_reason: "paused" }),
    ]);
  });

  it("settles a resume a crash cut short after checkout: available, setup still to run", async () => {
    addSession();
    const head = git(slot, ["rev-parse", "HEAD"]);
    saveMetadata(repo, new Map());
    putPausedRecord(repo, {
      id: "s1",
      state: "resuming",
      paused_at: 1,
      former_path: "/gone",
      branch: "feat",
      upstream_remote: "origin",
      upstream_merge: "refs/heads/feat",
      head,
      resume_path: slot,
      meta: { id: "s1", display_name: "Feature", description: "" },
    });
    appState.sessions.clear();

    await expect(listSessions(repo)).resolves.toEqual([
      expect.objectContaining({
        id: "s1",
        availability: "available",
        setup_pending: true,
      }),
    ]);
    expect(loadPausedRecords(repo)).toEqual([]);
  });

  it("auto-pauses only sessions idle long enough with nothing running", async () => {
    addSession();
    const later = Date.now() + 8 * 24 * 60 * 60 * 1000;

    expect(isIdle(0, 7, later)).toBe(true);
    expect(isIdle(Date.now(), 7, Date.now())).toBe(false);
    expect(isIdle(0, 0, later)).toBe(false);

    appState.terminals.set("t1", { sessionId: "s1", exitCode: null } as never);
    await expect(autoPauseIdleSessions(later)).resolves.toBe(0);
    await expect(autoPauseIdleSessions(Date.now())).resolves.toBe(0);

    appState.terminals.clear();
    await expect(autoPauseIdleSessions(later)).resolves.toBe(1);
    expect(appState.sessions.get("s1")?.unavailable_reason).toBe("paused");
    expect(capture).toHaveBeenCalledWith(
      "session_paused",
      expect.objectContaining({ trigger: "auto", outcome: "paused" }),
    );
  });

  it("refuses a second pause while one is under way", async () => {
    addSession();
    const first = await beginPause("s1", "manual");
    const second = await pauseSession("s1", "manual");

    expect(first.result.accepted).toBe(true);
    expect(second.refusals.map((r) => r.reason)).toEqual(["in_transition"]);
    await first.done;
  });
});
