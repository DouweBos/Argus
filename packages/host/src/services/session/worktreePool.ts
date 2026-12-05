/**
 * Reusable worktree folders. Sessions live in stable `slot-NN` folders so
 * caches keyed by absolute path (DerivedData, SwiftPM, Gradle) stay warm. A
 * released slot is scrubbed back to a pristine checkout — only the project's
 * declared keep globs survive — and waits in the pool for the next session.
 */

import fs from "node:fs";
import path from "node:path";
import { info, warn } from "@argus/host/logger";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { loadArgusConfig } from "./argusConfig";
import { normalizeKeepGlobs } from "./argusConfigNormalize";
import { addWorktree, fromGitPath, git, removeWorktree } from "./git";
import { archiveRunnerStores } from "./runnerArchive";
import { isOnMissingVolume } from "./volumeAvailability";
import { isInsideRoot, liveWorktreeRoots } from "./worktreeLocation";
import {
  addFreeSlot,
  dropFreeSlot,
  type FreeSlot,
  freeSlotsFor,
  loadFreeSlots,
} from "./worktreePoolStore";
import {
  clearSessionGitState,
  hasOperationInProgress,
  scrubWorktree,
} from "./worktreeScrub";

const SLOT_NAME = /^slot-\d{2,}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isSlotPath(worktreePath: string): boolean {
  return SLOT_NAME.test(path.basename(worktreePath));
}

export function slotName(n: number): string {
  return `slot-${String(n).padStart(2, "0")}`;
}

export interface PoolLimits {
  max_free: number;
  idle_days: number;
}

export function poolLimits(): PoolLimits {
  const s = loadAppSettings();

  return {
    max_free: s.worktree_pool_max_free ?? 4,
    idle_days: s.worktree_pool_idle_days ?? 14,
  };
}

interface ProjectPool {
  enabled: boolean;
  keep: string[];
}

export function projectPool(repoRoot: string): ProjectPool {
  let config: ReturnType<typeof loadArgusConfig> | null = null;
  try {
    config = loadArgusConfig(repoRoot);
  } catch {
    config = null;
  }

  return {
    enabled:
      config?.worktree_pool?.enabled !== false && poolLimits().max_free > 0,
    keep: normalizeKeepGlobs(config?.worktree_pool?.keep),
  };
}

/** Folders a pool operation is working on; listings must not adopt or drop them. */
const busyPaths = new Set<string>();

export function isPoolBusy(worktreePath: string): boolean {
  return busyPaths.has(worktreePath);
}

/** One pool operation per project at a time, so two sessions never take the same slot. */
const queues = new Map<string, Promise<unknown>>();

function serialized<T>(repoRoot: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(repoRoot) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(
    repoRoot,
    next.catch(() => undefined),
  );

  return next;
}

function registeredPaths(listing: string): Set<string> {
  return new Set(
    listing
      .split("\n")
      .filter((l) => l.startsWith("worktree "))
      .map((l) => fromGitPath(l.slice("worktree ".length))),
  );
}

async function nextSlotPath(repoRoot: string, root: string): Promise<string> {
  const registered = registeredPaths(
    await git(repoRoot, ["worktree", "list", "--porcelain"]).catch(() => ""),
  );
  for (let n = 1; ; n++) {
    const candidate = path.join(root, slotName(n));
    if (
      !fs.existsSync(candidate) &&
      !registered.has(candidate) &&
      !busyPaths.has(candidate)
    ) {
      return candidate;
    }
  }
}

/** What to check out: `create` makes a new branch at `start`; otherwise `start` is the branch. */
export interface SlotCheckout {
  create?: string;
  start: string;
}

function usable(slot: FreeSlot, root: string): boolean {
  return (
    path.dirname(slot.path) === root &&
    !isOnMissingVolume(slot.path) &&
    fs.existsSync(path.join(slot.path, ".git"))
  );
}

/**
 * A folder for a new session under `root`: the most recently released free
 * slot, scrubbed and switched to the branch, or a fresh `slot-NN`. The caller
 * owns the returned path, which stays in `claims` (listings skip those) until
 * the caller has recorded its session.
 */
export function acquireSlot(
  repoRoot: string,
  root: string,
  checkout: SlotCheckout,
  claims: Set<string>,
): Promise<string> {
  return serialized(repoRoot, async () => {
    const pool = projectPool(repoRoot);
    // A ref like HEAD means the project's HEAD, not the reused folder's.
    const start =
      checkout.create && checkout.start === "HEAD"
        ? (await git(repoRoot, ["rev-parse", "HEAD"])).trim()
        : checkout.start;
    const candidates = pool.enabled
      ? freeSlotsFor(repoRoot)
          .filter((s) => usable(s, root))
          .sort((a, b) => b.released_at - a.released_at)
      : [];

    for (const slot of candidates) {
      dropFreeSlot(slot.path);
      busyPaths.add(slot.path);
      claims.add(slot.path);
      let taken = false;
      try {
        try {
          await scrubWorktree(slot.path, pool.keep);
        } catch (e) {
          warn(
            `Free slot ${slot.path} couldn't be reset, removing it: ${String(e)}`,
          );
          await removeWorktree(repoRoot, slot.path).catch(() => undefined);
          continue;
        }
        try {
          await git(slot.path, [
            "checkout",
            "--force",
            "--quiet",
            ...(checkout.create ? ["-b", checkout.create] : []),
            start,
            "--",
          ]);
        } catch (e) {
          // The session's error (e.g. the branch is checked out elsewhere); the slot goes back.
          addFreeSlot(slot);
          throw e;
        }
        await scrubWorktree(slot.path, pool.keep);
        clearSessionGitState(slot.path);
        // Anything a crash left keyed to this folder goes before a new session sees it.
        archiveRunnerStores(slot.path, { repoRoot });
        info(`Reused ${slot.path} for '${checkout.create ?? start}'`);
        capturePool("reused", pool);
        taken = true;

        return slot.path;
      } finally {
        busyPaths.delete(slot.path);
        if (!taken) {
          claims.delete(slot.path);
        }
      }
    }

    const slotPath = await nextSlotPath(repoRoot, root);
    busyPaths.add(slotPath);
    claims.add(slotPath);
    try {
      await addWorktree(repoRoot, slotPath, [
        ...(checkout.create ? ["-b", checkout.create] : []),
        slotPath,
        start,
      ]);
    } catch (e) {
      claims.delete(slotPath);
      throw e;
    } finally {
      busyPaths.delete(slotPath);
    }
    // A slot number comes back after its folder was removed; so may its chats.
    archiveRunnerStores(slotPath, { repoRoot });
    capturePool("created", pool);

    return slotPath;
  });
}

export type ReleaseOutcome = "migrated" | "pooled" | "removed";

/** The live root a released folder is pooled under, or null when it can't be pooled. */
function poolRootFor(repoRoot: string, worktreePath: string): string | null {
  return (
    liveWorktreeRoots(repoRoot).find((root) =>
      isInsideRoot(root, worktreePath),
    ) ?? null
  );
}

/**
 * Give a deleted session's folder back: scrubbed, detached and pooled, or
 * removed when the pool is off, full, or the folder isn't Argus's. A
 * branch-named folder from before the pool is moved into the next slot.
 */
export function releaseWorktree(
  repoRoot: string,
  worktreePath: string,
): Promise<ReleaseOutcome> {
  return serialized(repoRoot, async () => {
    const pool = projectPool(repoRoot);
    const root = poolRootFor(repoRoot, worktreePath);
    const remove = async () => {
      await removeWorktree(repoRoot, worktreePath);
      capturePool("removed", pool);

      return "removed" as const;
    };
    if (
      !pool.enabled ||
      !root ||
      path.dirname(worktreePath) !== root ||
      isOnMissingVolume(worktreePath) ||
      hasOperationInProgress(worktreePath)
    ) {
      return remove();
    }

    busyPaths.add(worktreePath);
    let target = worktreePath;
    try {
      await scrubWorktree(worktreePath, pool.keep);
      await git(worktreePath, ["checkout", "--detach", "--quiet"]);
      clearSessionGitState(worktreePath);
      if (!isSlotPath(worktreePath)) {
        target = await nextSlotPath(repoRoot, root);
        busyPaths.add(target);
        await git(repoRoot, ["worktree", "move", worktreePath, target]);
      }
      addFreeSlot({
        path: target,
        repo_root: repoRoot,
        released_at: Date.now(),
      });
    } catch (e) {
      warn(`Couldn't pool ${worktreePath}, removing it: ${String(e)}`);
      busyPaths.delete(target);
      await removeWorktree(repoRoot, target);
      capturePool("removed", pool);

      return "removed";
    } finally {
      busyPaths.delete(worktreePath);
      busyPaths.delete(target);
    }
    const outcome = target === worktreePath ? "pooled" : "migrated";
    capturePool(outcome, pool);
    info(`Released ${worktreePath} to the pool (${outcome})`);
    await trimPool(repoRoot);

    return outcome;
  });
}

/** Free slots past the count or the age limit, oldest released first. */
export function excessFreeSlots(
  slots: FreeSlot[],
  limits: PoolLimits,
  now: number,
): FreeSlot[] {
  const newest = [...slots].sort((a, b) => b.released_at - a.released_at);

  return newest.filter(
    (slot, i) =>
      i >= limits.max_free ||
      (limits.idle_days > 0 &&
        now - slot.released_at >= limits.idle_days * DAY_MS),
  );
}

async function removeFreeSlot(slot: FreeSlot): Promise<boolean> {
  dropFreeSlot(slot.path);
  try {
    await removeWorktree(slot.repo_root, slot.path);

    return true;
  } catch (e) {
    warn(`Couldn't remove free slot ${slot.path}: ${String(e)}`);

    return false;
  }
}

async function trimPool(repoRoot: string): Promise<void> {
  const slots = freeSlotsFor(repoRoot);
  const gone = slots.filter((s) => !fs.existsSync(s.path));
  for (const slot of gone) {
    dropFreeSlot(slot.path);
  }
  const live = slots.filter(
    (s) => fs.existsSync(s.path) && !isOnMissingVolume(s.path),
  );
  for (const slot of excessFreeSlots(live, poolLimits(), Date.now())) {
    await removeFreeSlot(slot);
  }
}

/** The scheduled pass: apply the limits to every project's pool. */
export async function trimAllPools(): Promise<void> {
  const roots = new Set(loadFreeSlots().map((s) => s.repo_root));
  for (const repoRoot of roots) {
    await serialized(repoRoot, () => trimPool(repoRoot));
  }
}

/** Remove free slots now (a location change, or reclaiming disk). */
export async function discardFreeSlots(
  repoRoot: string,
  paths?: string[],
): Promise<string[]> {
  return serialized(repoRoot, async () => {
    const removed: string[] = [];
    for (const slot of freeSlotsFor(repoRoot)) {
      if (paths && !paths.includes(slot.path)) {
        continue;
      }
      if (await removeFreeSlot(slot)) {
        removed.push(slot.path);
      }
    }

    return removed;
  });
}

/**
 * A detached, clean `slot-NN` folder that nothing claims — left by a crash
 * between taking or releasing it — goes back to the pool.
 */
export async function reclaimStraySlot(
  repoRoot: string,
  worktreePath: string,
  claimed: boolean,
): Promise<void> {
  if (
    claimed ||
    busyPaths.has(worktreePath) ||
    !isSlotPath(worktreePath) ||
    !poolRootFor(repoRoot, worktreePath) ||
    [...appState.sessions.values()].some((s) => s.path === worktreePath)
  ) {
    return;
  }
  const status = await git(worktreePath, ["status", "--porcelain"]).catch(
    () => null,
  );
  if (status === null || status.trim() !== "") {
    return;
  }
  addFreeSlot({ path: worktreePath, repo_root: repoRoot, released_at: 0 });
}

function capturePool(
  action: "created" | "migrated" | "pooled" | "removed" | "reused",
  pool: ProjectPool,
): void {
  telemetryCapture("worktree_slot_used", {
    action,
    has_keep_globs: pool.keep.length > 0,
  });
}
