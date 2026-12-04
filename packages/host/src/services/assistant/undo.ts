/**
 * What the assistant changed in this chat, so each change card can undo it.
 * In memory: a change from before a restart is history, not something to undo.
 */

import type { AssistantSettingChange } from "@argus/remote-protocol";

const MAX_CHANGES = 100;
const changes: AssistantSettingChange[] = [];

export function recordChange(change: AssistantSettingChange): void {
  changes.unshift(change);
  changes.length = Math.min(changes.length, MAX_CHANGES);
}

export function findChange(id: string): AssistantSettingChange | null {
  return changes.find((c) => c.id === id) ?? null;
}

/** Newest first. */
export function listChanges(): AssistantSettingChange[] {
  return changes.map((c) => ({ ...c }));
}

export function clearChanges(): void {
  changes.length = 0;
}
