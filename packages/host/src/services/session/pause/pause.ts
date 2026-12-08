/**
 * Pausing a session: keep the session, its chats, branch and PR, and give its
 * folder back once everything in it is on the remote. Like an idle agent's
 * pause, but for the worktree.
 */

import type { Session } from "../models";
import type { PauseRefusal, PauseSessionResult } from "@argus/remote-protocol";
import { emitHostEvent } from "@argus/host/bus";
import { error, info, warn } from "@argus/host/logger";
import { appState } from "../../../state";
import { pauseAgent } from "../../agent/lifecycle";
import { discardSpare } from "../../agent/spares";
import { webBrowserPool } from "../../browser/pool";
import { browserViewDestroy } from "../../browser/view";
import { stopCodeSearches } from "../../code/search";
import { dropSymbolIndex } from "../../code/symbols";
import { stopCodeWatches } from "../../code/watch";
import { stopLanguageServers } from "../../lsp/manager";
import { deleteSessionSimulators } from "../../simulator/agentSimulators";
import { simulatorPool } from "../../simulator/pool";
import { capture } from "../../telemetry/telemetry";
import { destroyTerminal } from "../../terminal/multiplexer";
import { loadArgusConfig } from "../argusConfig";
import {
  effectiveAutoFetchMinutes,
  reconfigureAutoFetch,
  stopAutoFetch,
} from "../autoFetch";
import { trackSessionBranch, untrackSessionBranch } from "../branchTracker";
import { git } from "../git";
import { attachGitWatcher, detachGitWatcher } from "../gitWatcher";
import { getMeta, isValidWorktree, loadMetadata } from "../metadata";
import { defaultArgusConfig } from "../models";
import { archiveRunnerStores } from "../runnerArchive";
import { unwatchSession } from "../sessionOps";
import { teardownSession } from "../teardown";
import { releaseWorktree } from "../worktreePool";
import {
  currentBranch,
  gitRefusals,
  pauseRefusals,
  upstreamOf,
} from "./conditions";
import { dropMetaEntry, pauseTransitions } from "./listing";
import {
  dropPausedRecord,
  type PausedRecord,
  pausedSessionPath,
  putPausedRecord,
} from "./store";

export type PauseTrigger = "archive" | "auto" | "manual";

function announce(session: Session): void {
  appState.sessions.set(session.id, session);
  emitHostEvent("session:updated", {
    id: session.id,
    repo_root: session.repo_root,
    path: session.path,
    availability: session.availability,
    unavailable_reason: session.unavailable_reason,
    paused_at: session.paused_at ?? null,
    pause_transition: session.pause_transition ?? null,
    pause_error: session.pause_error ?? null,
    status: session.status,
  });
}

/** Stop everything that runs in the folder; chats stay resumable, as after an idle pause. */
async function quiesce(session: Session): Promise<void> {
  const { id } = session;
  discardSpare(id, "session");
  for (const agent of [...appState.agents.values()]) {
    if (agent.sessionId !== id) {
      continue;
    }
    if (
      !agent.paused &&
      agent.status !== "stopped" &&
      agent.status !== "error"
    ) {
      await pauseAgent(agent.agentId, 0).catch((e: unknown) =>
        warn(`[pause] agent ${agent.agentId}: ${String(e)}`),
      );
    }
    await simulatorPool.releaseSimulator(agent.agentId).catch(() => undefined);
    await webBrowserPool.releaseBrowser(agent.agentId).catch(() => undefined);
  }
  for (const [terminalId, terminal] of [...appState.terminals.entries()]) {
    if (terminal.sessionId === id) {
      try {
        destroyTerminal(terminalId);
      } catch {
        // Already gone.
      }
    }
  }
  if (appState.browserSessions.has(id)) {
    await browserViewDestroy(id).catch(() => undefined);
  }
  await stopLanguageServers(id).catch(() => undefined);
  stopCodeSearches(id);
  stopCodeWatches(id);
  dropSymbolIndex(id);
  unwatchSession(id);
  detachGitWatcher(id);
  untrackSessionBranch(id);
  stopAutoFetch(id);
}

/** One that came alive while it was being stopped: its folder can't go. */
function agentStillRunning(sessionId: string): boolean {
  return [...appState.agents.values()].some(
    (a) =>
      a.sessionId === sessionId &&
      !a.paused &&
      a.status !== "stopped" &&
      a.status !== "error",
  );
}

/** Back to how it was before the pause started, folder and all. */
function restoreWatching(session: Session): void {
  trackSessionBranch(session.id);
  attachGitWatcher(session.id, session.path).catch(() => undefined);
  try {
    const config = loadArgusConfig(session.repo_root) ?? defaultArgusConfig();
    reconfigureAutoFetch(
      session.id,
      session.repo_root,
      effectiveAutoFetchMinutes(
        session,
        config.auto_fetch_minutes,
        config.protected_branches,
      ),
    );
  } catch {
    // No config: no auto-fetch.
  }
}

function markPaused(session: Session, record: PausedRecord): void {
  putPausedRecord(session.repo_root, { ...record, state: "paused" });
  session.path = pausedSessionPath(session.repo_root, session.id);
  session.availability = "unavailable";
  session.unavailable_reason = "paused";
  session.unavailable_volume = null;
  session.volume = null;
  session.paused_at = record.paused_at;
  session.pause_transition = null;
  session.pause_error = null;
  session.status = "ready";
  announce(session);
}

async function journal(session: Session): Promise<PausedRecord> {
  const dir = session.path;
  const branch = (await currentBranch(dir)) ?? session.branch;
  const upstream = await upstreamOf(dir, branch);
  if (!upstream) {
    throw `Its branch ${branch} hasn't been pushed`;
  }
  const head = (await git(dir, ["rev-parse", "HEAD"])).trim();
  const meta = getMeta(loadMetadata(session.repo_root), dir) ?? {
    id: session.id,
    display_name: session.display_name ?? null,
    description: session.description,
    base_branch: session.base_branch ?? null,
  };
  const record: PausedRecord = {
    id: session.id,
    state: "pausing",
    paused_at: Date.now(),
    former_path: dir,
    branch,
    upstream_remote: upstream.remote,
    upstream_merge: upstream.merge,
    head,
    meta: {
      ...meta,
      id: session.id,
      display_name: session.display_name ?? meta.display_name ?? null,
      description: session.description,
      linked_repos: session.linked_repos,
      cross_project_of: session.cross_project_of,
      branch,
      kind: "worktree",
    },
  };
  putPausedRecord(session.repo_root, record);

  return record;
}

/** One repo's folder: stop, check again, tear down, release. */
async function pauseOne(session: Session): Promise<void> {
  const formerPath = session.path;
  const record = await journal(session);
  let released = false;
  try {
    await quiesce(session);
    if (agentStillRunning(session.id)) {
      throw "An agent started working in it";
    }
    // An agent may have written something before it stopped.
    const late = await gitRefusals(session, false);
    if (late.length > 0) {
      throw late.map((r) => r.message).join("; ");
    }
    await teardownSession(session);
    released = true;
    await releaseWorktree(session.repo_root, formerPath);
  } catch (e) {
    if (released && !isValidWorktree(formerPath)) {
      // The folder went anyway, and everything in it was on the remote.
      warn(`[pause] ${session.id} release stopped short: ${String(e)}`);
      dropMetaEntry(session.repo_root, formerPath, session.id);
      markPaused(session, record);

      return;
    }
    dropPausedRecord(session.repo_root, session.id);
    restoreWatching(session);
    throw e;
  }
  // The folder is gone or pooled now; what's left can't bring it back.
  try {
    archiveRunnerStores(formerPath, {
      sessionId: session.id,
      branch: record.branch,
      repoRoot: session.repo_root,
    });
    dropMetaEntry(session.repo_root, formerPath, session.id);
  } catch (e) {
    warn(`[pause] ${session.id} tidying up: ${String(e)}`);
  }
  markPaused(session, record);
  await deleteSessionSimulators(session.id, "paused").catch(() => undefined);
  info(`Paused session ${session.id}`);
}

function capturePause(
  trigger: PauseTrigger,
  outcome: "failed" | "paused" | "refused",
  session: Session,
  refusals: PauseRefusal[] = [],
): void {
  capture("session_paused", {
    trigger,
    outcome,
    reason: refusals[0]?.reason ?? "none",
    cross_project: Boolean(session.linked_repos?.length),
  });
}

/** Members first: the primary's record carries their links. */
function membersOf(session: Session): Session[] {
  return (session.linked_repos ?? [])
    .map((r) => appState.sessions.get(r.session_id))
    .filter((s): s is Session => Boolean(s));
}

/**
 * Pause it if nothing would be lost, else say every reason why not. The work
 * runs in the background; `pause_transition` shows it.
 */
export async function pauseSession(
  id: string,
  trigger: PauseTrigger,
): Promise<PauseSessionResult> {
  return (await beginPause(id, trigger)).result;
}

const DONE = Promise.resolve();

/** {@link pauseSession}, plus when the background work is over. */
export async function beginPause(
  id: string,
  trigger: PauseTrigger,
): Promise<{ result: PauseSessionResult; done: Promise<void> }> {
  const session = appState.sessions.get(id);
  if (!session) {
    throw `Session not found: ${id}`;
  }
  if (pauseTransitions.has(id)) {
    return {
      result: {
        accepted: false,
        refusals: [
          {
            reason: "in_transition",
            message: "It's already being paused or resumed",
          },
        ],
      },
      done: DONE,
    };
  }
  const refusals = await pauseRefusals(session, { auto: trigger === "auto" });
  // Checked again: a second request may have started while git was asked.
  if (refusals.length > 0 || pauseTransitions.has(id)) {
    if (trigger !== "auto" && refusals.length > 0) {
      capturePause(trigger, "refused", session, refusals);
    }

    return {
      result: {
        accepted: false,
        refusals: refusals.length
          ? refusals
          : [
              {
                reason: "in_transition",
                message: "It's already being paused or resumed",
              },
            ],
      },
      done: DONE,
    };
  }
  const all = [...membersOf(session), session];
  for (const s of all) {
    pauseTransitions.add(s.id);
    s.pause_transition = "pausing";
    s.pause_error = null;
    announce(s);
  }
  const done = (async () => {
    try {
      for (const s of all) {
        await pauseOne(s);
      }
      capturePause(trigger, "paused", session);
    } catch (e) {
      const message = typeof e === "string" ? e : String(e);
      error(`Pausing session ${id} failed: ${message}`);
      for (const s of all) {
        if (s.unavailable_reason !== "paused") {
          s.pause_transition = null;
          s.pause_error = `Couldn't pause: ${message}`;
          announce(s);
        }
      }
      capturePause(trigger, "failed", session);
    } finally {
      for (const s of all) {
        pauseTransitions.delete(s.id);
      }
    }
  })().catch(() => undefined);

  return { result: { accepted: true, refusals: [] }, done };
}
