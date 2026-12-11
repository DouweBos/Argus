/**
 * The `delete_paths` CTA: measure what would go, then delete it. Both re-run
 * every safety check against the disk as it is now, never as the run saw it.
 */

import type { ProposalCleanupResult } from "./models";
import type { DeletePathsPreview } from "@argus/remote-protocol";
import fs from "node:fs";
import os from "node:os";
import { info } from "@argus/host/logger";
import { capture } from "../../telemetry/telemetry";
import { bucketBytes, bucketCount } from "../../worktreeCleanup/summary";
import { type PathSafetyEnv, checkDeletePaths } from "./pathSafety";

function liveEnv(): PathSafetyEnv {
  return {
    home: os.homedir(),
    now: Date.now(),
    uid: typeof process.getuid === "function" ? process.getuid() : null,
  };
}

export async function previewDeletePaths(
  paths: string[],
  env: PathSafetyEnv = liveEnv(),
): Promise<DeletePathsPreview> {
  const { ok, refusals } = await checkDeletePaths(paths, env);

  return {
    entries: ok.map((p) => ({
      path: p.input,
      bytes: p.real === null ? null : p.bytes,
    })),
    total_bytes: ok.reduce((sum, p) => sum + p.bytes, 0),
    refusals,
  };
}

/**
 * Deletes for good rather than to the Trash: these are rebuildable caches and
 * build output, and the Trash keeps the bytes on the same disk. Throws (and
 * deletes nothing) on any refusal, or when every path failed.
 */
export async function deletePaths(
  paths: string[],
  env: PathSafetyEnv = liveEnv(),
): Promise<ProposalCleanupResult> {
  const { ok, refusals } = await checkDeletePaths(paths, env);
  if (refusals.length > 0) {
    report("refused", 0, 0);
    throw `Nothing was deleted. ${refusals
      .map((r) =>
        r.path ? `${r.path} ${r.reason}` : `This proposal ${r.reason}`,
      )
      .join("; ")}.`;
  }

  const result: ProposalCleanupResult = {
    freed_bytes: 0,
    deleted: [],
    missing: [],
    failed: [],
  };
  for (const entry of ok) {
    if (entry.real === null) {
      result.missing.push(entry.input);
      continue;
    }
    try {
      // `rm` never follows a link inside the tree; the root was checked not to be one.
      await fs.promises.rm(entry.real, { recursive: true, maxRetries: 2 });
      result.deleted.push(entry.input);
      result.freed_bytes += entry.bytes;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      result.failed.push({
        path: entry.input,
        error: code ?? (err instanceof Error ? err.message : String(err)),
      });
    }
  }

  let outcome: "deleted" | "failed" | "partial" = "deleted";
  if (result.failed.length > 0) {
    outcome = result.deleted.length > 0 ? "partial" : "failed";
  }
  report(outcome, result.deleted.length, result.freed_bytes);
  if (outcome === "failed") {
    throw `Nothing was deleted. ${result.failed
      .map((f) => `${f.path}: ${f.error}`)
      .join("; ")}`;
  }
  info(
    `delete_paths: removed ${result.deleted.length}, freed ${result.freed_bytes} bytes, ${result.failed.length} failed`,
  );

  return result;
}

function report(
  outcome: "deleted" | "failed" | "partial" | "refused",
  deleted: number,
  freed: number,
): void {
  capture("proposal_paths_deleted", {
    outcome,
    paths_bucket: bucketCount(deleted),
    freed_bucket: bucketBytes(freed),
  });
}
