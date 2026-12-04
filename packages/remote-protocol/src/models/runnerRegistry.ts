import { z } from "zod";
import { RunnerIcon } from "./llm";

/** How an ACP Registry agent runs: `npx`/`uvx` on demand, or a downloaded binary. */
export const RunnerRegistryDistribution = z.enum(["npx", "uvx", "binary"]);
export type RunnerRegistryDistribution = z.infer<
  typeof RunnerRegistryDistribution
>;

/** `installing` while a binary downloads; `failed` keeps the last attempt's error. */
export const RunnerRegistryStatus = z.enum(["idle", "installing", "failed"]);
export type RunnerRegistryStatus = z.infer<typeof RunnerRegistryStatus>;

export const RunnerRegistryInstalled = z.object({
  version: z.string(),
  /** The runner it registers as, `registry:<id>`. */
  runnerId: z.string(),
  distribution: RunnerRegistryDistribution,
});
export type RunnerRegistryInstalled = z.infer<typeof RunnerRegistryInstalled>;

/** One agent in the ACP Registry, and where it stands on this computer. */
export const RunnerRegistryAgent = z.object({
  id: z.string(),
  name: z.string(),
  /** The registry's latest version. */
  version: z.string(),
  description: z.string(),
  repository: z.string().nullable(),
  website: z.string().nullable(),
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  authors: z.array(z.string()),
  /** The registry's SVG icon URL. */
  icon: z.string().nullable(),
  /** The icon as a runner mark; null draws a generic glyph, absent from older hosts. */
  mark: RunnerIcon.nullable().optional(),
  /** How it would run here; null when the registry has nothing for this computer. */
  distribution: RunnerRegistryDistribution.nullable(),
  /** A binary with no checksum in the registry: installed (or would be) without verifying it. */
  unverified: z.boolean(),
  /** A built-in runner already covers this agent; it can't be added. */
  builtInRunnerId: z.string().nullable(),
  installed: RunnerRegistryInstalled.nullable(),
  updateAvailable: z.boolean(),
  status: RunnerRegistryStatus,
  error: z.string().nullable(),
});
export type RunnerRegistryAgent = z.infer<typeof RunnerRegistryAgent>;

export const RunnerRegistryListing = z.object({
  agents: z.array(RunnerRegistryAgent),
  /** When the list was fetched from the registry (ms). */
  fetchedAt: z.number(),
  /** The registry couldn't be reached, so this is the cached copy. */
  offline: z.boolean(),
});
export type RunnerRegistryListing = z.infer<typeof RunnerRegistryListing>;
