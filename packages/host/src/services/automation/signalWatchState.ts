/**
 * What the signal watcher remembers between polls, persisted: per automation,
 * the event keys it has seen and each follow's cursor. A leaf, so the follow
 * service can start a cursor without importing the watcher.
 */

import type { SignalWatchState } from "./signalTrigger";
import fs from "node:fs";
import { warn } from "@argus/host/logger";
import { writeJson } from "./jsonFile";
import { signalWatchFilePath } from "./paths";

let cache: Record<string, SignalWatchState> | null = null;

export function loadState(): Record<string, SignalWatchState> {
  if (cache) {
    return cache;
  }
  try {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(signalWatchFilePath(), "utf8"),
    );
    cache =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, SignalWatchState>)
        : {};
  } catch {
    cache = {};
  }

  return cache;
}

export function saveState(state: Record<string, SignalWatchState>): void {
  cache = state;
  try {
    writeJson(signalWatchFilePath(), state);
  } catch (e) {
    warn(`signal watch: could not save state: ${String(e)}`);
  }
}

export function resetSignalWatchState(): void {
  cache = null;
}

/** Start a follow's cursor at `at`, so only what happens after it fires. */
export function setFollowCursor(
  automationId: string,
  followId: string,
  at: number,
): void {
  const state = loadState();
  const current = state[automationId] ?? { key: "", seen: {} };
  saveState({
    ...state,
    [automationId]: {
      ...current,
      cursors: { ...current.cursors, [followId]: at },
    },
  });
}

/** Move a follow's cursor forward to `at`, never back. */
export function advanceFollowCursor(
  automationId: string,
  followId: string,
  at: number,
): void {
  const current = loadState()[automationId]?.cursors?.[followId];
  if (current === undefined || current < at) {
    setFollowCursor(automationId, followId, at);
  }
}
