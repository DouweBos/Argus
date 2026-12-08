/**
 * Auto-pause: a session nobody has touched for `auto_pause_idle_days`, with
 * everything on the remote and nothing running, gives its folder back.
 */

import type { Session } from "../models";
import { createLogger } from "@argus/host/logger";
import { appState } from "../../../state";
import {
  agentActivity,
  chatActivityByRepo,
  lastCommitAt,
} from "../../worktreeCleanup/inspect";
import { getMeta, loadMetadata } from "../metadata";
import { hasActiveAgent, hasRunningTerminal } from "./conditions";
import { beginPause } from "./pause";
import { autoPauseIdleDays } from "./settings";

const log = createLogger("autoPause");
const DAY_MS = 24 * 60 * 60 * 1000;

/** Worth measuring: a plain worktree session that's ready and has nothing running. */
export function autoPauseCandidate(session: Session): boolean {
  return (
    session.kind === "worktree" &&
    !session.cross_project_of &&
    session.status === "ready" &&
    session.availability !== "unavailable" &&
    !session.setup_pending &&
    !session.pause_transition &&
    !hasActiveAgent(session.id) &&
    !hasRunningTerminal(session.id)
  );
}

/** Its latest commit, agent event, finished chat or resume. */
export async function lastActivityAt(
  session: Session,
  chats: Map<string, number>,
  resumedAt: number,
): Promise<number> {
  return Math.max(
    await lastCommitAt(session.path),
    agentActivity(session.id).at,
    chats.get(session.id) ?? 0,
    resumedAt,
  );
}

export function isIdle(
  lastActivity: number,
  days: number,
  now: number,
): boolean {
  return days > 0 && now - lastActivity >= days * DAY_MS;
}

/** One pass: pause every idle session that qualifies. Returns how many were paused. */
export async function autoPauseIdleSessions(now = Date.now()): Promise<number> {
  const days = autoPauseIdleDays();
  if (days === 0) {
    return 0;
  }
  let paused = 0;
  for (const repoRoot of appState.repoRoots) {
    const sessions = [...appState.sessions.values()].filter(
      (s) => s.repo_root === repoRoot && autoPauseCandidate(s),
    );
    if (sessions.length === 0) {
      continue;
    }
    const chats = chatActivityByRepo(repoRoot);
    const meta = loadMetadata(repoRoot);
    for (const session of sessions) {
      const at = await lastActivityAt(
        session,
        chats,
        getMeta(meta, session.path)?.resumed_at ?? 0,
      );
      if (!isIdle(at, days, now) || !autoPauseCandidate(session)) {
        continue;
      }
      try {
        const { result, done } = await beginPause(session.id, "auto");
        await done;
        if (result.accepted && session.unavailable_reason === "paused") {
          paused += 1;
        }
      } catch (e) {
        log.warn(`auto-pause of a session failed:`, e);
      }
    }
  }
  if (paused > 0) {
    log.info(`auto-paused ${paused} idle session(s)`);
  }

  return paused;
}
