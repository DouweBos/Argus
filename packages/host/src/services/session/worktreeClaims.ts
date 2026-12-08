/**
 * Worktree folders being checked out for a session, and taking one. Listing
 * skips claimed paths: git registers them long before `worktree add` returns.
 */

import type { WorktreePurpose } from "./worktreeLocationCore";
import { canonicalPath } from "@argus/host-kit";
import fs from "node:fs";
import path from "node:path";
import { worktreesRoot } from "./git";
import { assertWorktreeBaseAvailable } from "./volumeAvailability";
import { acquireSlot, type SlotCheckout } from "./worktreePool";

/**
 * Worktrees a pending session is still checking out. Git registers the path
 * long before `worktree add` returns, and listing must not adopt it as a
 * second session that then outlives the real one and keeps its branch taken.
 */
export const creatingWorktreePaths = new Set<string>();

/** A pool slot under the purpose's root, spelled the way git lists it. */
export async function takeSlot(
  repoRoot: string,
  purpose: WorktreePurpose,
  checkout: SlotCheckout,
): Promise<string> {
  const worktreesDir = canonicalPath(worktreesRoot(repoRoot, purpose));
  assertWorktreeBaseAvailable(path.dirname(worktreesDir));
  fs.mkdirSync(worktreesDir, { recursive: true });

  return acquireSlot(repoRoot, worktreesDir, checkout, creatingWorktreePaths);
}
