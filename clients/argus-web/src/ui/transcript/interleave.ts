import type { RemoteMessage } from "../../lib/protocol";

/**
 * Client-only messages slotted in by time, after any message from the same moment. While older pages
 * are still unloaded (`complete` false), ones older than the first loaded
 * message wait for them rather than pile up at the top.
 */
export function interleaveByTime(
  messages: readonly RemoteMessage[],
  extra: readonly RemoteMessage[],
  complete: boolean,
): RemoteMessage[] {
  const firstAt = messages.find((m) => m.timestamp != null)?.timestamp;
  const pending = [...extra]
    .filter((a) => complete || firstAt == null || (a.timestamp ?? 0) >= firstAt)
    .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  const out: RemoteMessage[] = [];
  let next = 0;
  for (const msg of messages) {
    while (
      next < pending.length &&
      msg.timestamp != null &&
      (pending[next].timestamp ?? 0) < msg.timestamp
    ) {
      out.push(pending[next++]);
    }
    out.push(msg);
  }

  return out.concat(pending.slice(next));
}
