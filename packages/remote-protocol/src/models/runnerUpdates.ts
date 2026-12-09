import { z } from "zod";
import { RunnerIcon } from "./llm";

/** How a runner's CLI was installed, which decides where its updates come from. */
export const RunnerInstallMethod = z.enum([
  "bun",
  "homebrew",
  "native",
  "npm",
  "pnpm",
]);
export type RunnerInstallMethod = z.infer<typeof RunnerInstallMethod>;

/** `updated` stays listed until the next check, so the card can say it worked. */
export const RunnerUpdateStatus = z.enum([
  "available",
  "failed",
  "updated",
  "updating",
]);
export type RunnerUpdateStatus = z.infer<typeof RunnerUpdateStatus>;

export const RunnerUpdateStep = z.enum(["installing", "verifying", "waiting"]);
export type RunnerUpdateStep = z.infer<typeof RunnerUpdateStep>;

/** One installed runner CLI that has a newer version. */
export const RunnerUpdate = z.object({
  runnerId: z.string(),
  displayName: z.string(),
  /** The runner's mark; null draws a generic glyph. */
  icon: RunnerIcon.nullable(),
  installedVersion: z.string(),
  latestVersion: z.string(),
  method: RunnerInstallMethod,
  status: RunnerUpdateStatus,
  /** While updating: what it's doing now, as a label to show. */
  step: RunnerUpdateStep.nullable(),
  stepLabel: z.string().nullable(),
  /** 0-based position of `step` among `stepCount`, for a progress bar. */
  stepIndex: z.number().int().min(0),
  stepCount: z.number().int().min(1),
  /** When the update started (ms), for an elapsed time. */
  startedAt: z.number().nullable(),
  error: z.string().nullable(),
  /** Agents mid-turn on this runner: updating waits until they finish. */
  busyAgents: z.number().int().min(0),
  /** Live agents on this runner, which keep the old version until they restart. */
  runningAgents: z.number().int().min(0),
});
export type RunnerUpdate = z.infer<typeof RunnerUpdate>;

export const RunnerUpdatesState = z.object({
  /** Outdated runners not dismissed at their latest version, plus any updating or just updated. */
  updates: z.array(RunnerUpdate),
  /** When the last check finished (ms); null before the first. */
  checkedAt: z.number().nullable(),
  checking: z.boolean(),
});
export type RunnerUpdatesState = z.infer<typeof RunnerUpdatesState>;

/** `check` looks once at launch and every few hours; `auto` also installs; `off` never looks. */
export const RunnerUpdateMode = z.enum(["auto", "check", "off"]);
export type RunnerUpdateMode = z.infer<typeof RunnerUpdateMode>;
