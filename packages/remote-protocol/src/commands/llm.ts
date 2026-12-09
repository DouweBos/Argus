import { z } from "zod";
import {
  CustomRunner,
  CustomRunnerPreset,
  RegisteredRunner,
  RunnerAccount,
  RunnerSetupSource,
  RunnerSetupStarted,
  RunnerSetupStep,
} from "../models/llm";
import {
  RunnerRegistryAgent,
  RunnerRegistryListing,
} from "../models/runnerRegistry";
import { RunnerUpdatesState } from "../models/runnerUpdates";
import { type CommandSpec, NoParams, Void } from "./spec";

export const LLM_COMMANDS = {
  llm_list_runners: {
    tier: "admin",
    params: NoParams,
    result: z.array(RegisteredRunner),
  },
  /**
   * Re-bind one agent to another runner. Only legal while that agent has no
   * conversation yet — the host enforces it.
   */
  set_agent_runner: {
    tier: "admin",
    params: z.object({ agentId: z.string(), runnerId: z.string() }),
    result: z.null(),
  },
  /**
   * Install a runner's CLI, or sign in to or out of it, in a terminal of its
   * own (or the install page, for a CLI with no command). The runner is
   * re-probed and `llm:runners_changed` fires once the terminal exits.
   */
  /** Installed runner CLIs with a newer version; `refresh` checks again first. */
  list_runner_updates: {
    tier: "monitor",
    params: z.object({ refresh: z.boolean().optional() }),
    result: RunnerUpdatesState,
  },
  /** Starts the runner's own updater; `runner-updates:changed` carries its progress. */
  update_runner: {
    tier: "control",
    params: z.object({ runnerId: z.string() }),
    result: RunnerUpdatesState,
  },
  /** Hides a runner's update until a newer version comes out; no id dismisses every row. */
  dismiss_runner_update: {
    tier: "control",
    params: z.object({ runnerId: z.string().optional() }),
    result: RunnerUpdatesState,
  },
  llm_runner_setup: {
    tier: "admin",
    params: z.object({
      runnerId: z.string(),
      step: RunnerSetupStep,
      source: RunnerSetupSource.optional(),
    }),
    result: RunnerSetupStarted,
  },
  /**
   * Every runner besides Claude Code: installed, signed in, and as whom.
   * `refresh` re-probes (only `runnerId`, when given) instead of reading the cache.
   */
  llm_runner_accounts: {
    tier: "admin",
    params: z.object({
      refresh: z.boolean().optional(),
      runnerId: z.string().optional(),
    }),
    result: z.array(RunnerAccount),
  },
  llm_list_custom_runners: {
    tier: "admin",
    params: NoParams,
    result: z.array(CustomRunner),
  },
  llm_list_custom_runner_presets: {
    tier: "admin",
    params: NoParams,
    result: z.array(CustomRunnerPreset),
  },
  /** Insert or replace a custom runner; an entry without an id gets one. */
  llm_save_custom_runner: {
    tier: "admin",
    params: z.object({ runner: CustomRunner.partial() }),
    result: CustomRunner,
  },
  llm_delete_custom_runner: {
    tier: "admin",
    params: z.object({ id: z.string() }),
    result: Void,
  },
  /**
   * The ACP Registry's agents and which are added here. Served from a cache
   * that refreshes in the background; `refresh` waits for the network.
   */
  runner_registry_list: {
    tier: "admin",
    params: z.object({ refresh: z.boolean().optional() }),
    result: RunnerRegistryListing,
  },
  /**
   * Add a registry agent as a runner (`registry:<id>`). A binary downloads in
   * the background: the agent comes back `installing`, then `idle` or `failed`.
   */
  runner_registry_add: {
    tier: "admin",
    params: z.object({ id: z.string() }),
    result: RunnerRegistryAgent,
  },
  /** Install the registry's newer version, switch to it and delete the old one. */
  runner_registry_update: {
    tier: "admin",
    params: z.object({ id: z.string() }),
    result: RunnerRegistryAgent,
  },
  /** Remove the runner and its files; null when the registry no longer lists it. */
  runner_registry_remove: {
    tier: "admin",
    params: z.object({ id: z.string() }),
    result: RunnerRegistryAgent.nullable(),
  },
} as const satisfies Record<string, CommandSpec>;
