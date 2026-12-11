import type { ProposalCleanupResult } from "@argus/remote-protocol";
import { formatByteCount } from "@argus/peacock";

/** What a `delete_paths` cleanup did, one line per fact: freed, then each failure. */
export function cleanupNote(result: ProposalCleanupResult): string[] {
  return [
    `Freed ${formatByteCount(result.freed_bytes)}.`,
    ...result.failed.map((f) => `Couldn't delete ${f.path}: ${f.error}`),
  ];
}
