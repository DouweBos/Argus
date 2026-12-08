/**
 * Resuming a paused session: its branch checked out again at the remote's
 * commit, in a free pool folder when there is one, then the project's setup.
 */

import type { Session } from "../models";
import { emitHostEvent } from "@argus/host/bus";
import { error, info } from "@argus/host/logger";
import { appState } from "../../../state";
import { capture } from "../../telemetry/telemetry";
import {
  createTerminal,
  SETUP_TERMINAL_TITLE,
  setupShell,
} from "../../terminal/multiplexer";
import { loadArgusConfig } from "../argusConfig";
import { effectiveAutoFetchMinutes, reconfigureAutoFetch } from "../autoFetch";
import { trackSessionBranch } from "../branchTracker";
import { setLinkedRepos } from "../crossProjectState";
import { git } from "../git";
import { loadMetadata, normalizeMetaKey, saveMetadata } from "../metadata";
import { defaultArgusConfig } from "../models";
import { runSetupPipeline } from "../setup";
import { mountRootFor } from "../volumeAvailability";
import { creatingWorktreePaths, takeSlot } from "../worktreeClaims";
import { fetchUpstream, trackingRef, type Upstream } from "./conditions";
import { isPausedSession, pauseTransitions } from "./listing";
import {
  dropPausedRecord,
  type PausedRecord,
  pausedRecord,
  putPausedRecord,
} from "./store";

function announce(session: Session): void {
  appState.sessions.set(session.id, session);
  emitHostEvent("session:updated", {
    id: session.id,
    repo_root: session.repo_root,
    path: session.path,
    availability: session.availability ?? "available",
    unavailable_reason: session.unavailable_reason,
    paused_at: session.paused_at ?? null,
    pause_transition: session.pause_transition ?? null,
    pause_error: session.pause_error ?? null,
    status: session.status,
    volume: session.volume ?? null,
  });
}

function upstreamOfRecord(record: PausedRecord): Upstream {
  return { remote: record.upstream_remote, merge: record.upstream_merge };
}

/** A folder with the branch at its remote commit, tracking it again. */
async function placeBranch(
  repoRoot: string,
  record: PausedRecord,
): Promise<string> {
  const upstream = upstreamOfRecord(record);
  const tracking = trackingRef(upstream);
  const hasLocal = await git(repoRoot, [
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/heads/${record.branch}`,
  ]).then(
    () => true,
    () => false,
  );
  let dir: string;
  if (hasLocal) {
    await git(repoRoot, ["branch", "--force", record.branch, tracking]);
    dir = await takeSlot(repoRoot, "user", { start: record.branch });
  } else {
    dir = await takeSlot(repoRoot, "user", {
      create: record.branch,
      start: tracking,
    });
  }
  await git(dir, ["config", `branch.${record.branch}.remote`, upstream.remote]);
  await git(dir, ["config", `branch.${record.branch}.merge`, upstream.merge]);

  return dir;
}

/** The project's setup, as a new session gets it, in its own Setup terminal. */
function runResumedSetup(session: Session): void {
  const { id, repo_root: repoRoot } = session;
  let terminalId: string | null = null;
  try {
    terminalId = createTerminal(
      id,
      undefined,
      setupShell(),
      SETUP_TERMINAL_TITLE,
    );
    const t = appState.terminals.get(terminalId);
    if (t) {
      t.locked = true;
    }
  } catch (e) {
    info(`Could not spawn a setup terminal for ${id}: ${String(e)}`);
  }
  if (terminalId) {
    session.setup_terminal_id = terminalId;
    emitHostEvent(`session:setup_terminal:${id}`, {
      terminalId,
      title: "Setup",
    });
  }
  const config = loadArgusConfig(repoRoot) ?? defaultArgusConfig();
  runSetupPipeline(repoRoot, session.path, config, id, terminalId)
    .then(() => {
      const current = appState.sessions.get(id);
      if (current) {
        current.status = "ready";
        reconfigureAutoFetch(
          id,
          repoRoot,
          effectiveAutoFetchMinutes(
            current,
            config.auto_fetch_minutes,
            config.protected_branches,
          ),
        );
      }
      emitHostEvent(`session:status:${id}`, "ready");
    })
    .catch((e: unknown) => {
      const message = typeof e === "string" ? e : String(e);
      error(`Setup after resuming ${id} failed: ${message}`);
      const current = appState.sessions.get(id);
      if (current) {
        current.status = { error: message };
      }
      emitHostEvent(`session:status:${id}`, `error:${message}`);
    });
}

async function resumeOne(
  session: Session,
  record: PausedRecord,
): Promise<void> {
  const repoRoot = session.repo_root;
  const dir = await placeBranch(repoRoot, record);
  try {
    putPausedRecord(repoRoot, {
      ...record,
      state: "resuming",
      resume_path: dir,
    });
    const meta = loadMetadata(repoRoot);
    meta.set(normalizeMetaKey(dir), {
      ...record.meta,
      id: session.id,
      branch: record.branch,
      kind: "worktree",
      resumed_at: Date.now(),
    });
    saveMetadata(repoRoot, meta);
    session.path = dir;
    session.branch = record.branch;
    session.volume = mountRootFor(dir, process.platform);
    session.availability = "available";
    session.unavailable_reason = undefined;
    session.paused_at = null;
    session.pause_transition = null;
    session.pause_error = null;
    session.status = "initializing";
    dropPausedRecord(repoRoot, session.id);
  } finally {
    creatingWorktreePaths.delete(dir);
  }
  announce(session);
  emitHostEvent(`session:status:${session.id}`, "initializing");
  trackSessionBranch(session.id);
  runResumedSetup(session);
  info(`Resumed session ${session.id} at ${dir}`);
}

function gone(record: PausedRecord): string {
  return `Its branch ${record.branch} is no longer on ${record.upstream_remote} (its pull request may have been merged and the branch deleted), so there's nothing to resume. Delete the session instead.`;
}

/**
 * Check every repo's branch is still on its remote, then bring the folders
 * back in the background. A branch that's gone fails here, rather than being
 * recreated from the base.
 */
export async function resumeSession(id: string): Promise<void> {
  const session = appState.sessions.get(id);
  if (!session) {
    throw `Session not found: ${id}`;
  }
  if (!isPausedSession(session)) {
    throw "This session isn't paused";
  }
  if (pauseTransitions.has(id) || session.pause_transition) {
    throw "This session is already being paused or resumed";
  }
  const members = (session.linked_repos ?? [])
    .map((r) => appState.sessions.get(r.session_id))
    .filter((s): s is Session => Boolean(s && isPausedSession(s)));
  const all = [...members, session];
  const records = new Map<string, PausedRecord>();
  for (const s of all) {
    const record = pausedRecord(s.repo_root, s.id);
    if (!record) {
      throw "This session's pause record is missing";
    }
    const fetched = await fetchUpstream(s.repo_root, upstreamOfRecord(record));
    if (fetched.kind === "gone") {
      capture("session_resumed", { outcome: "branch_gone" });
      throw gone(record);
    }
    if (fetched.kind === "failed") {
      capture("session_resumed", { outcome: "fetch_failed" });
      throw `Couldn't reach ${record.upstream_remote}: ${fetched.message}`;
    }
    records.set(s.id, record);
  }
  for (const s of all) {
    pauseTransitions.add(s.id);
    s.pause_transition = "resuming";
    s.pause_error = null;
    announce(s);
    putPausedRecord(s.repo_root, { ...records.get(s.id)!, state: "resuming" });
  }
  (async () => {
    try {
      for (const s of all) {
        await resumeOne(s, records.get(s.id)!);
      }
      if (members.length > 0 && session.linked_repos) {
        setLinkedRepos(
          session,
          session.linked_repos.map((r) => ({
            ...r,
            worktree_path:
              appState.sessions.get(r.session_id)?.path ?? r.worktree_path,
          })),
        );
      }
      capture("session_resumed", { outcome: "resumed" });
    } catch (e) {
      const message = typeof e === "string" ? e : String(e);
      error(`Resuming session ${id} failed: ${message}`);
      for (const s of all) {
        if (isPausedSession(s)) {
          const record = records.get(s.id)!;
          putPausedRecord(s.repo_root, {
            ...record,
            state: "paused",
            resume_path: undefined,
            error: `Couldn't resume: ${message}`,
          });
          s.pause_transition = null;
          s.pause_error = `Couldn't resume: ${message}`;
          announce(s);
        }
      }
      capture("session_resumed", { outcome: "failed" });
    } finally {
      for (const s of all) {
        pauseTransitions.delete(s.id);
      }
    }
  })().catch(() => undefined);
}
