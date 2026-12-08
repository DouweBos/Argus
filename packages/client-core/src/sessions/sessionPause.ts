/**
 * Paused sessions: their folder was removed with everything on the remote,
 * and resuming checks the branch out again. A paused session is unavailable
 * with `paused_at` set; unavailable without it means its drive is missing.
 */

import type { RemoteSession } from "@argus/remote-protocol";

type Session = Pick<
  RemoteSession,
  "availability" | "pause_transition" | "paused_at"
>;

/** What a paused session says about itself, wherever it's shown. */
export const PAUSED_EXPLANATION =
  "Its folder was removed to free up space; everything in it is on the remote.";

export function isSessionPaused(session: Session): boolean {
  return session.availability === "unavailable" && session.paused_at != null;
}

/** The drive holding it is disconnected, as opposed to paused. */
export function isSessionOffline(session: Session): boolean {
  return session.availability === "unavailable" && session.paused_at == null;
}

/** Only a worktree of its own, not a linked repo, and not mid-transition. */
export function canPauseSession(
  session: Pick<RemoteSession, "cross_project_of" | "kind"> & Session,
): boolean {
  return (
    session.kind === "worktree" &&
    !session.cross_project_of &&
    !isSessionPaused(session) &&
    session.availability !== "unavailable" &&
    !session.pause_transition
  );
}

export function canResumeSession(session: Session): boolean {
  return isSessionPaused(session) && !session.pause_transition;
}

/** "Paused", "Pausing…", "Resuming…", or null for a session that is none. */
export function pauseLabel(session: Session): string | null {
  switch (session.pause_transition) {
    case "pausing":
      return "Pausing…";
    case "resuming":
      return "Resuming…";
    default:
      return isSessionPaused(session) ? "Paused" : null;
  }
}
