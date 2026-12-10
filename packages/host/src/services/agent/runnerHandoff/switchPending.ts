/** Chats waiting for their turn to end before moving to another runner; a leaf, so the queue can ask. */

export interface PendingSwitch {
  runnerId: string;
  model: string | null;
}

const pending = new Map<string, PendingSwitch>();

export function isRunnerSwitchPending(agentId: string): boolean {
  return pending.has(agentId);
}

export function pendingRunnerSwitch(agentId: string): PendingSwitch | null {
  return pending.get(agentId) ?? null;
}

/** True when this is the first switch waiting; a later pick replaces it. */
export function setPendingRunnerSwitch(
  agentId: string,
  next: PendingSwitch,
): boolean {
  const first = !pending.has(agentId);
  pending.set(agentId, next);

  return first;
}

export function clearPendingRunnerSwitch(agentId: string): void {
  pending.delete(agentId);
}
