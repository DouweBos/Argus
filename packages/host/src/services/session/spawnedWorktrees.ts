/**
 * Worktrees Claude Code makes for a subagent (`isolation: "worktree"`) land in
 * the main checkout's `.claude/worktrees/agent-<id>`, whichever session's agent
 * asked for them, and Argus adopts every worktree as a session. Linking each
 * one to the session that spawned it lists it under that session and lets it
 * go when that session is deleted.
 */

import type { Session } from "./models";
import { canonicalPath } from "@argus/host-kit";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { info } from "@argus/host/logger";
import { appState } from "../../state";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { git } from "./git";
import {
  getMeta,
  loadMetadata,
  normalizeMetaKey,
  saveMetadata,
} from "./metadata";
import { claudeWorktreesRoot } from "./worktreeLocation";

/** Worktree path → the session that spawned it, for worktrees not adopted yet. */
const pending = new Map<string, string>();

/** The id Claude Code's Agent tool reports for the subagent it started. */
export function subagentIdFromResult(text: string): string | null {
  return /\bagentId:\s*([a-z0-9]{6,})/i.exec(text)?.[1] ?? null;
}

function worktreePathFor(parent: Session, subagentId: string): string {
  return canonicalPath(
    path.join(claudeWorktreesRoot(parent.repo_root), `agent-${subagentId}`),
  );
}

/** A subagent was started from `sessionId`; its worktree, if it gets one, belongs to that session. */
export function noteSubagentStarted(
  sessionId: string,
  subagentId: string,
): void {
  const parent = appState.sessions.get(sessionId);
  if (!parent) {
    return;
  }
  const target = worktreePathFor(parent, subagentId);
  const child = [...appState.sessions.values()].find(
    (s) => canonicalPath(s.path) === target,
  );
  if (child) {
    linkSpawned(child, sessionId);
  } else {
    pending.set(target, sessionId);
  }
}

/** The spawning session of a worktree being adopted now, when its subagent started first. */
export function claimSpawnedWorktree(worktreePath: string): string | null {
  const key = canonicalPath(worktreePath);
  const sessionId = pending.get(key) ?? null;
  pending.delete(key);

  return sessionId;
}

/** List `child` under `spawnedBy`, which then settles it when it goes. */
export function linkSpawned(child: Session, spawnedBy: string | null): void {
  if ((child.spawned_by_session_id ?? null) === spawnedBy) {
    return;
  }
  child.spawned_by_session_id = spawnedBy;
  try {
    const meta = loadMetadata(child.repo_root);
    const entry = getMeta(meta, child.path);
    if (entry) {
      meta.set(normalizeMetaKey(child.path), {
        ...entry,
        spawned_by_session_id: spawnedBy,
      });
      saveMetadata(child.repo_root, meta);
    }
  } catch {
    // Non-fatal: the next listing writes it from memory.
  }
  emitHostEvent("session:updated", {
    id: child.id,
    spawned_by_session_id: spawnedBy,
  });
}

/** Nothing would be lost: no uncommitted changes, and every commit is already on `onto`. */
async function safeToDrop(child: Session, onto: string[]): Promise<boolean> {
  try {
    if ((await git(child.path, ["status", "--porcelain"])).trim()) {
      return false;
    }
    for (const base of onto) {
      const cherry = await git(child.repo_root, [
        "cherry",
        base,
        child.branch,
      ]).catch(() => null);
      if (
        cherry !== null &&
        !cherry.split("\n").some((l) => l.startsWith("+"))
      ) {
        return true;
      }
    }
  } catch {
    // Unreadable: keep it.
  }

  return false;
}

/**
 * The worktrees `parent`'s agents spawned, settled before it goes: a clean one
 * whose work already landed is deleted with it; any other stays, on its own.
 */
export async function settleSpawnedWorktrees(
  parent: Session,
  onto: string[],
  remove: (id: string) => Promise<void>,
): Promise<void> {
  const children = [...appState.sessions.values()].filter(
    (s) => s.spawned_by_session_id === parent.id && s.status !== "deleting",
  );
  for (const child of children) {
    let deleted = false;
    if (await safeToDrop(child, onto)) {
      deleted = await remove(child.id).then(
        () => true,
        (e: unknown) => {
          info(`spawned worktree ${child.branch} kept: ${String(e)}`);

          return false;
        },
      );
    }
    if (!deleted) {
      linkSpawned(child, null);
    }
    telemetryCapture("spawned_worktree_settled", {
      outcome: deleted ? "deleted" : "kept",
    });
  }
}
