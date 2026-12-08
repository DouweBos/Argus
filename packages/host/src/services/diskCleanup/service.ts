/**
 * Disk cleanup: what Argus's build output takes up, and reclaiming the part
 * nobody owns any more. Sizes are measured only when asked.
 */

import type { FoundItem } from "./scan";
import type {
  DiskCategory,
  DiskCategoryUsage,
  DiskCleanupPolicy,
  DiskReclaim,
  DiskUsage,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { createLogger } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import { autoPauseIdleDays } from "../session/pause/settings";
import { poolLimits } from "../session/worktreePool";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { bucketBytes, bucketCount } from "../worktreeCleanup/summary";
import { scanDisk } from "./scan";

const log = createLogger("diskCleanup");

export const DISK_CATEGORIES: DiskCategory[] = [
  "free_slots",
  "derived_data",
  "simulators",
  "leftovers",
  "disposable",
];
/** Free slots are the pool's warm caches; only a person empties them. */
const SCHEDULED_CATEGORIES = DISK_CATEGORIES.filter((c) => c !== "free_slots");
const ITEMS_SHOWN = 50;

export function diskPolicy(): DiskCleanupPolicy {
  const limits = poolLimits();

  return {
    enabled: loadAppSettings().disk_cleanup_enabled ?? true,
    pool_max_free: limits.max_free,
    pool_idle_days: limits.idle_days,
    auto_pause_idle_days: autoPauseIdleDays(),
  };
}

export async function setDiskPolicy(
  policy: DiskCleanupPolicy,
): Promise<DiskCleanupPolicy> {
  await saveAppSettings({
    disk_cleanup_enabled: policy.enabled,
    worktree_pool_max_free: policy.pool_max_free,
    worktree_pool_idle_days: policy.pool_idle_days,
    ...(policy.auto_pause_idle_days === undefined
      ? {}
      : { auto_pause_idle_days: policy.auto_pause_idle_days }),
  });

  return diskPolicy();
}

function stateFile(): string {
  return path.join(argusHomeDir(), "disk-cleanup.json");
}

function lastReclaim(): DiskReclaim | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as {
      last_reclaim?: DiskReclaim;
    };

    return parsed.last_reclaim ?? null;
  } catch {
    return null;
  }
}

function saveLastReclaim(result: DiskReclaim): void {
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(
      stateFile(),
      JSON.stringify({ last_reclaim: result }, null, 2),
    );
  } catch (e) {
    log.warn("couldn't save the last reclaim:", e);
  }
}

export function summarize(items: FoundItem[]): DiskCategoryUsage[] {
  return DISK_CATEGORIES.map((category) => {
    const mine = items
      .filter((i) => i.category === category)
      .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));

    return {
      category,
      count: mine.length,
      bytes: mine.reduce((sum, i) => sum + (i.bytes ?? 0), 0),
      items: mine.slice(0, ITEMS_SHOWN).map((i) => ({
        category,
        name: i.name,
        project_name: i.project_name,
        path: i.path,
        bytes: i.bytes,
      })),
    };
  });
}

export async function diskUsage(): Promise<DiskUsage> {
  const categories = summarize(await scanDisk(DISK_CATEGORIES));
  const reclaimable = categories.reduce((sum, c) => sum + c.bytes, 0);
  telemetryCapture("disk_usage_scanned", {
    reclaimable_bucket: bucketBytes(reclaimable),
    items_bucket: bucketCount(categories.reduce((n, c) => n + c.count, 0)),
  });

  return {
    scanned_at: Date.now(),
    categories,
    reclaimable_bytes: reclaimable,
    policy: diskPolicy(),
    last_reclaim: lastReclaim(),
  };
}

let running: Promise<DiskReclaim> | null = null;

/** One reclaim at a time: a second request joins the one in flight. */
export function reclaimDisk(
  trigger: DiskReclaim["trigger"],
  categories: DiskCategory[] = trigger === "scheduled"
    ? SCHEDULED_CATEGORIES
    : DISK_CATEGORIES,
): Promise<DiskReclaim> {
  running ??= reclaim(trigger, categories).finally(() => {
    running = null;
  });

  return running;
}

async function reclaim(
  trigger: DiskReclaim["trigger"],
  categories: DiskCategory[],
): Promise<DiskReclaim> {
  // Scanned again here, so nothing that changed since the last look is removed blind.
  const items = await scanDisk(categories);
  let freed = 0;
  let removed = 0;
  let failed = 0;
  for (const item of items) {
    try {
      await item.remove();
      removed += 1;
      freed += item.bytes ?? 0;
    } catch (e) {
      failed += 1;
      log.warn(`couldn't reclaim a ${item.category} item:`, e);
    }
  }
  const result: DiskReclaim = {
    at: Date.now(),
    trigger,
    freed_bytes: freed,
    removed,
    failed,
  };
  saveLastReclaim(result);
  log.info(`${trigger} reclaim removed ${removed} item(s), ${failed} failed`);
  if (trigger === "manual" || removed > 0 || failed > 0) {
    telemetryCapture("disk_reclaimed", {
      trigger,
      items_bucket: bucketCount(removed),
      freed_bucket: bucketBytes(freed),
      failed: failed > 0,
    });
  }

  return result;
}

/** The scheduled pass, on the worktree cleanup's clock. */
export function scheduledDiskReclaim(): void {
  if (!diskPolicy().enabled) {
    return;
  }
  reclaimDisk("scheduled").catch((e) =>
    log.error("scheduled disk reclaim failed:", e),
  );
}
