/**
 * Paused sessions in the listing, and settling a pause or resume a crash cut
 * short: the session comes back either still available or properly paused.
 */

import { info } from "@argus/host/logger";
import { appState } from "../../../state";
import { crossProjectFields } from "../crossProjectState";
import { fromGitPath, git } from "../git";
import {
  getMeta,
  isValidWorktree,
  loadMetadata,
  normalizeMetaKey,
  saveMetadata,
} from "../metadata";
import { existingBranchField, type Session } from "../models";
import { isFreeSlot } from "../worktreePoolStore";
import {
  dropPausedRecord,
  loadPausedRecords,
  type PausedRecord,
  pausedSessionPath,
  putPausedRecord,
} from "./store";

/** Sessions being paused or resumed right now, by this process. */
export const pauseTransitions = new Set<string>();

export function isPausedSession(session: Session): boolean {
  return session.unavailable_reason === "paused";
}

/** A paused session as the lists draw it, from its record. */
export function pausedSession(repoRoot: string, record: PausedRecord): Session {
  const m = record.meta;

  return {
    id: record.id,
    kind: "worktree",
    branch: record.branch,
    display_name: m.display_name ?? null,
    description: m.description,
    path: pausedSessionPath(repoRoot, record.id),
    repo_root: repoRoot,
    status: "ready",
    env_index: null,
    base_branch: m.base_branch ?? null,
    parent_session_id: m.parent_session_id ?? null,
    spawned_by_session_id: m.spawned_by_session_id ?? null,
    runner_id: m.runner_id ?? null,
    model: m.model ?? null,
    claude_account_id: m.claude_account_id ?? null,
    linked_issue: m.linked_issue ?? null,
    design_refs: m.design_refs ?? null,
    compare_group: m.compare_group ?? null,
    ...existingBranchField(m),
    ...crossProjectFields(m),
    availability: "unavailable",
    unavailable_reason: "paused",
    unavailable_volume: null,
    volume: null,
    paused_at: record.paused_at,
    pause_transition: record.state === "resuming" ? "resuming" : null,
    pause_error: record.error ?? null,
  };
}

/** Drop the index entry at `worktreePath` if it is still this session's. */
export function dropMetaEntry(
  repoRoot: string,
  worktreePath: string,
  id: string,
): void {
  const meta = loadMetadata(repoRoot);
  if (getMeta(meta, worktreePath)?.id === id) {
    meta.delete(normalizeMetaKey(worktreePath));
    saveMetadata(repoRoot, meta);
  }
}

/** Where git has `branch` checked out, if anywhere. */
async function worktreeOnBranch(
  repoRoot: string,
  branch: string,
): Promise<string | null> {
  let listing: string;
  try {
    listing = await git(repoRoot, ["worktree", "list", "--porcelain"]);
  } catch {
    return null;
  }
  let current: string | null = null;
  for (const line of listing.split("\n")) {
    if (line.startsWith("worktree ")) {
      current = fromGitPath(line.slice("worktree ".length).trim());
    } else if (line === `branch refs/heads/${branch}` && current) {
      return current;
    }
  }

  return null;
}

async function onBranch(dir: string, branch: string): Promise<boolean> {
  if (!isValidWorktree(dir) || isFreeSlot(dir)) {
    return false;
  }
  try {
    const head = (
      await git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"])
    ).trim();

    return head === branch;
  } catch {
    return false;
  }
}

/**
 * A record left in `pausing` or `resuming` by a process that's gone. Its
 * folder decides: still checked out on the branch means it never left (or
 * already came back); otherwise the pause went through.
 */
async function settle(repoRoot: string, record: PausedRecord): Promise<void> {
  if (record.state === "pausing") {
    if (await onBranch(record.former_path, record.branch)) {
      dropPausedRecord(repoRoot, record.id);
      info(`Pause of ${record.id} didn't finish; it stays as it was`);
    } else {
      dropMetaEntry(repoRoot, record.former_path, record.id);
      putPausedRecord(repoRoot, { ...record, state: "paused" });
      info(`Pause of ${record.id} finished after a restart`);
    }

    return;
  }
  const placed =
    record.resume_path && (await onBranch(record.resume_path, record.branch))
      ? record.resume_path
      : await worktreeOnBranch(repoRoot, record.branch);
  if (placed && (await onBranch(placed, record.branch))) {
    // Checked out, but setup may not have run: the session says so.
    const meta = loadMetadata(repoRoot);
    meta.set(normalizeMetaKey(placed), {
      ...record.meta,
      id: record.id,
      branch: record.branch,
      kind: "worktree",
      setup_pending: true,
      resumed_at: Date.now(),
    });
    saveMetadata(repoRoot, meta);
    dropPausedRecord(repoRoot, record.id);
    info(`Resume of ${record.id} finished after a restart`);
  } else {
    putPausedRecord(repoRoot, {
      ...record,
      state: "paused",
      resume_path: undefined,
    });
    info(`Resume of ${record.id} didn't finish; it stays paused`);
  }
}

/** Settle what a crash left half done; before the index is read, since this writes it. */
export async function settlePauses(repoRoot: string): Promise<void> {
  for (const record of loadPausedRecords(repoRoot)) {
    if (record.state !== "paused" && !pauseTransitions.has(record.id)) {
      await settle(repoRoot, record);
    }
  }
}

/** Every paused session of the project, as the lists draw it. */
export function listPausedSessions(repoRoot: string): Session[] {
  const out: Session[] = [];
  for (const record of loadPausedRecords(repoRoot)) {
    if (record.state === "pausing") {
      continue; // Still listed from its folder.
    }
    const live = appState.sessions.get(record.id);
    if (live) {
      // Mid-resume it already lists from its new folder.
      if (isPausedSession(live)) {
        out.push({ ...live });
      }
      continue;
    }
    const session = pausedSession(repoRoot, record);
    appState.sessions.set(record.id, session);
    out.push({ ...session });
  }

  return out;
}

/** Delete a paused session: its record, and its branch when asked. */
export async function deletePausedRecord(
  session: Session,
  deleteBranch: boolean,
): Promise<void> {
  dropPausedRecord(session.repo_root, session.id);
  if (deleteBranch && session.branch) {
    await git(session.repo_root, ["branch", "-D", session.branch]).catch(
      () => undefined,
    );
  }
}
