/**
 * Released worktree folders waiting for their next session:
 * `$ARGUS_HOME/worktree-pool.json`. Held slots are ordinary sessions and are
 * not recorded here.
 */

import path from "node:path";
import { argusHomeDir } from "../../lib/argusHome";
import { readEnvelope, writeJson } from "../automation/jsonFile";

const SCHEMA_VERSION = 1;

export interface FreeSlot {
  path: string;
  repo_root: string;
  /** Epoch ms the last session released it. */
  released_at: number;
}

function filePath(): string {
  return path.join(argusHomeDir(), "worktree-pool.json");
}

let cache: { file: string; slots: FreeSlot[] } | null = null;

export function loadFreeSlots(): FreeSlot[] {
  const file = filePath();
  if (cache?.file !== file) {
    cache = {
      file,
      slots: readEnvelope<FreeSlot>(
        file,
        "worktree pool",
        "slots",
        SCHEMA_VERSION,
      ),
    };
  }

  return cache.slots.map((s) => ({ ...s }));
}

export function saveFreeSlots(slots: FreeSlot[]): void {
  const file = filePath();
  writeJson(file, { version: SCHEMA_VERSION, slots });
  cache = { file, slots: slots.map((s) => ({ ...s })) };
}

export function freeSlotsFor(repoRoot: string): FreeSlot[] {
  return loadFreeSlots().filter((s) => s.repo_root === repoRoot);
}

export function isFreeSlot(worktreePath: string): boolean {
  return loadFreeSlots().some((s) => s.path === worktreePath);
}

export function addFreeSlot(slot: FreeSlot): void {
  saveFreeSlots([...loadFreeSlots().filter((s) => s.path !== slot.path), slot]);
}

export function dropFreeSlot(worktreePath: string): void {
  const slots = loadFreeSlots();
  if (slots.some((s) => s.path === worktreePath)) {
    saveFreeSlots(slots.filter((s) => s.path !== worktreePath));
  }
}
