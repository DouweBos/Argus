import { z } from "zod";

/**
 * What disk cleanup can reclaim: released worktree folders, DerivedData of
 * removed worktrees, simulators of removed projects, leftover folders and
 * agent temp files, and output a project declared disposable.
 */
export const DiskCategory = z.enum([
  "free_slots",
  "derived_data",
  "simulators",
  "leftovers",
  "disposable",
]);
export type DiskCategory = z.infer<typeof DiskCategory>;

export const DiskItem = z.object({
  category: DiskCategory,
  /** Folder or device name. */
  name: z.string(),
  project_name: z.string().nullable(),
  path: z.string(),
  /** Size on disk; null when it couldn't be measured. */
  bytes: z.number().nullable(),
});
export type DiskItem = z.infer<typeof DiskItem>;

export const DiskCategoryUsage = z.object({
  category: DiskCategory,
  count: z.number().int().nonnegative(),
  bytes: z.number(),
  /** The largest items, at most 50. */
  items: z.array(DiskItem),
});
export type DiskCategoryUsage = z.infer<typeof DiskCategoryUsage>;

/** App settings behind disk cleanup, with defaults applied. */
export const DiskCleanupPolicy = z.object({
  /** Reclaim on a schedule (everything but released folders). */
  enabled: z.boolean(),
  /** Released worktree folders kept per project; 0 turns reuse off. */
  pool_max_free: z.number().int().nonnegative(),
  /** Days a released folder waits before it is removed; 0 never. */
  pool_idle_days: z.number().int().nonnegative(),
  /**
   * Days without activity before a session whose work is all pushed is
   * paused (its folder removed); 0 never. Absent on older hosts and clients,
   * which leave it as it is.
   */
  auto_pause_idle_days: z.number().int().nonnegative().optional(),
});
export type DiskCleanupPolicy = z.infer<typeof DiskCleanupPolicy>;

export const DiskReclaim = z.object({
  at: z.number(),
  trigger: z.enum(["manual", "scheduled"]),
  freed_bytes: z.number(),
  removed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});
export type DiskReclaim = z.infer<typeof DiskReclaim>;

export const DiskUsage = z.object({
  scanned_at: z.number(),
  categories: z.array(DiskCategoryUsage),
  reclaimable_bytes: z.number(),
  policy: DiskCleanupPolicy,
  last_reclaim: DiskReclaim.nullable(),
});
export type DiskUsage = z.infer<typeof DiskUsage>;
