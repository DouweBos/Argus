/** Ports a host embedder (e.g. Playable) lets non-admin control devices forward to. */
const allowed = new Map<number, number>();

/**
 * Lets an unscoped device with `control` tunnel to exactly this port, e.g. an
 * embedder's dev server. Returns an undo; every other port stays admin only.
 */
export function allowTunnelPort(port: number): () => void {
  if (!Number.isInteger(port) || port < 1 || port > 0xffff) {
    throw new Error(`invalid tunnel port: ${String(port)}`);
  }
  allowed.set(port, (allowed.get(port) ?? 0) + 1);
  let undone = false;

  return () => {
    if (undone) {
      return;
    }
    undone = true;
    const count = (allowed.get(port) ?? 1) - 1;
    if (count > 0) {
      allowed.set(port, count);
    } else {
      allowed.delete(port);
    }
  };
}

export function isTunnelPortAllowed(port: number): boolean {
  return allowed.has(port);
}
