import type { AgentStopReason } from "@argus/remote-protocol";
import { statfs } from "node:fs/promises";

export type { AgentStopReason };

/** Below this much free space an agent can't write its transcript or tool output. */
export const LOW_DISK_BYTES = 256 * 1024 * 1024;

const DISK_FULL = /ENOSPC|no space left on device|disk (is )?full/i;

/** What a stderr line says about why the process may be about to die. */
export type StderrHint = "auth" | "disk_full";

export function stderrHint(
  line: string,
  authFailed: boolean,
): StderrHint | null {
  if (DISK_FULL.test(line)) {
    return "disk_full";
  }

  return authFailed ? "auth" : null;
}

/** Free bytes on the volume holding `path`; null when it can't be read. */
export async function freeBytes(path: string): Promise<number | null> {
  try {
    const stats = await statfs(path);

    return stats.bavail * stats.bsize;
  } catch {
    return null;
  }
}

export async function isDiskLow(path: string): Promise<boolean> {
  const free = await freeBytes(path);

  return free !== null && free < LOW_DISK_BYTES;
}

/** Why a process that nobody stopped went away, most specific first. */
export function classifyStop(exit: {
  code: number;
  signal: string | null;
  hint: StderrHint | null;
  diskLow: boolean;
  limitStalled: boolean;
}): AgentStopReason {
  if (exit.hint === "disk_full" || exit.diskLow) {
    return "disk_full";
  }
  if (exit.limitStalled) {
    return "usage_limit";
  }
  if (exit.hint === "auth") {
    return "auth";
  }
  // 128 + n is how a shell reports a signal death.
  if (exit.signal || exit.code > 128) {
    return "killed";
  }

  return exit.code === 0 ? "exited" : "crashed";
}
