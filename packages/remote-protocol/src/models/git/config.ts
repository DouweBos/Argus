/** Project config (a checked-in `.argus.json` plus the layer stored on the host) and per-developer project settings. */

import { z } from "zod";
import { NewAgentWorkspace } from "../sessions";
import { ReleaseNotePatternConfig } from "./releaseNotes";

/** A `setup.copy` / `setup.symlink` entry: a bare path/glob, or one with excludes. */
export const SetupCopyEntry = z.union([
  z.string(),
  z.object({ path: z.string(), exclude: z.array(z.string()).optional() }),
]);
export type SetupCopyEntry = z.infer<typeof SetupCopyEntry>;

export const ArgusSetupConfig = z.object({
  /** Directories/files to copy from the main repo into the new worktree. */
  copy: z.array(SetupCopyEntry),
  /** Files to symlink from the main repo into the new worktree. */
  symlink: z.array(SetupCopyEntry),
  /** Shell commands run inside the new worktree after copy/symlink. */
  commands: z.array(z.string()),
});
export type ArgusSetupConfig = z.infer<typeof ArgusSetupConfig>;

export const ArgusTerminalConfig = z.object({
  /** Human-readable label shown on the tab. */
  name: z.string(),
  /** Relative directory (from the session root) to start the shell in. */
  dir: z.string(),
});
export type ArgusTerminalConfig = z.infer<typeof ArgusTerminalConfig>;

export const WorkspaceEnvStrategy = z.enum(["hash", "sequential"]);
export type WorkspaceEnvStrategy = z.infer<typeof WorkspaceEnvStrategy>;

export const WorkspaceEnvConfig = z.object({
  /** Env var name (e.g. `ARGUS_PORT`, `RCT_METRO_PORT`). */
  name: z.string(),
  /** Starting integer. Final value is `base_value + offset`. */
  base_value: z.number(),
  /** Modulus for the hash strategy (default 1000). */
  range: z.number(),
  /** How to compute the per-session offset. */
  strategy: WorkspaceEnvStrategy,
});
export type WorkspaceEnvConfig = z.infer<typeof WorkspaceEnvConfig>;

/** A single entry in `.argus.json` `run` — a labelled shell command. */
export const ArgusRunCommand = z.object({
  /** User-visible label for the command (also used as its identifier). */
  title: z.string(),
  /** Shell command to execute (e.g. `npx expo start`). */
  command: z.string(),
  /** Relative directory (from the session root) to run in. Defaults to the root. */
  cwd: z.string().optional(),
  /** Re-running kills the existing session with the same title first. */
  restartOnRerun: z.boolean(),
  /** Titles of other run commands that must already be running first. */
  requires: z.array(z.string()).optional(),
});
export type ArgusRunCommand = z.infer<typeof ArgusRunCommand>;

/** A related project that agents can spawn worktrees in. */
export const RelatedProject = z.object({
  /** Relative path from this project's root to the related project's root. */
  path: z.string(),
  /** Human-readable description of what this project is. */
  description: z.string(),
});
export type RelatedProject = z.infer<typeof RelatedProject>;

/** JSON-facing shape for custom browser device presets in `.argus.json`. */
export const BrowserPresetConfig = z.object({
  /** Viewport height in CSS pixels. */
  height: z.number(),
  /** Unique preset identifier (e.g. "iphone-15-pro"). */
  id: z.string(),
  /** Display name shown in the preset picker. Defaults to `id`. */
  label: z.string().optional(),
  /** Custom user-agent string. Defaults to a desktop Chrome UA. */
  user_agent: z.string().optional(),
  /** Viewport width in CSS pixels. */
  width: z.number(),
});
export type BrowserPresetConfig = z.infer<typeof BrowserPresetConfig>;

/**
 * A deep link entry surfaced by the runtime toolbar's "Link" dropdown: a leaf
 * link, or a folder grouping nested entries.
 */
export interface SimulatorDeeplinkConfig {
  /** Display name shown in the dropdown (e.g. "Settings", "Profile"). */
  label: string;
  /** URL or custom-scheme deep link. Leaf entries only. */
  url?: string;
  /** Nested entries when this is a folder. Mutually exclusive with `url`. */
  children?: SimulatorDeeplinkConfig[];
}
export const SimulatorDeeplinkConfig: z.ZodType<SimulatorDeeplinkConfig> =
  z.lazy(() =>
    z.object({
      label: z.string(),
      url: z.string().optional(),
      children: z.array(SimulatorDeeplinkConfig).optional(),
    }),
  );

export const ArgusLlmConfig = z.object({
  /** Runner id, e.g. "claude-code". Absent falls back to the app default. */
  runner: z.string().nullish(),
  /** Default model id for this project. Absent lets the runner pick. */
  model: z.string().nullish(),
});
export type ArgusLlmConfig = z.infer<typeof ArgusLlmConfig>;

const AutonomyCeiling = z.enum(["auto_merge", "draft", "pr", "propose"]);

/** The `automations` block of `.argus.json`. */
export const ProjectAutomationConfig = z.object({
  /** Highest rung any automation may reach in this repo. */
  autonomy_ceiling: AutonomyCeiling.nullish(),
  /** Automation ids or template ids this repo opts out of entirely. */
  disabled: z.array(z.string()).optional(),
  /** Globs no automation-started branch may touch. Added to the automation's own list. */
  path_denylist: z.array(z.string()).optional(),
});
export type ProjectAutomationConfig = z.infer<typeof ProjectAutomationConfig>;

/** The `worktree_pool` block of `.argus.json`. */
export const WorktreePoolConfig = z.object({
  /** False gives every session a fresh folder. Defaults to true. */
  enabled: z.boolean().nullish(),
  /** Gitignore-style patterns of ignored build caches kept across sessions. */
  keep: z.array(z.string()).optional(),
});
export type WorktreePoolConfig = z.infer<typeof WorktreePoolConfig>;

/** The `disk_cleanup` block of `.argus.json`. */
export const DiskCleanupConfig = z.object({
  /** Ignored or untracked output in this project's worktree folders that cleanup may delete. */
  disposable: z
    .array(
      z.object({
        glob: z.string(),
        older_than_days: z.number().nullish(),
      }),
    )
    .optional(),
});
export type DiskCleanupConfig = z.infer<typeof DiskCleanupConfig>;

/** The `teardown` block of `.argus.json`: commands run before a worktree is removed. */
export const TeardownConfig = z.object({
  commands: z.array(z.string()),
});
export type TeardownConfig = z.infer<typeof TeardownConfig>;

/** A project's `.argus.json`, normalized. */
export const ArgusConfig = z.object({
  setup: ArgusSetupConfig.describe(
    "Setup instructions run once when a new session is created.",
  ),
  teardown: TeardownConfig.nullish().describe(
    "Commands run in the worktree before it is removed.",
  ),
  terminals: z
    .array(ArgusTerminalConfig)
    .describe("Terminals to auto-open when a session is selected."),
  workspace_env: z
    .array(WorkspaceEnvConfig)
    .describe(
      "Env vars with a unique integer per session (e.g. for port allocation).",
    ),
  run: z
    .array(ArgusRunCommand)
    .describe("Ordered list of run commands shown in the app's run menu."),
  related_projects: z
    .array(RelatedProject)
    .optional()
    .describe(
      "Related projects that agents can create worktrees in and work on.",
    ),
  browser_url: z
    .string()
    .nullish()
    .describe("Default URL to load in the embedded web browser."),
  icon: z
    .string()
    .nullish()
    .describe(
      "The project's icon, repo-relative: a PNG or ICO, an .appiconset or an Icon Composer .icon folder.",
    ),
  browser_presets: z
    .array(BrowserPresetConfig)
    .describe("Custom browser device presets for the web browser panel."),
  protected_branches: z
    .array(z.string())
    .describe(
      "Branches updated through a pull request instead of a direct merge.",
    ),
  default_base_branch: z
    .string()
    .nullish()
    .describe("Preferred default source branch for new sessions."),
  single_runtime: z
    .boolean()
    .nullish()
    .describe(
      "Only one runtime may be active across all of this project's sessions.",
    ),
  new_agent_workspace: NewAgentWorkspace.nullish().describe(
    "Where an agent started from the project's home works by default: `current` (the checkout) or `worktree` (a new worktree). Absent follows the app setting.",
  ),
  auto_continue_on_limit: z
    .boolean()
    .nullish()
    .describe(
      'Send "continue" to an agent stalled on a plan limit once it resets.',
    ),
  auto_switch_account_on_limit: z
    .boolean()
    .nullish()
    .describe(
      "Move an agent stalled on a plan limit to the Claude account with the most usage left.",
    ),
  protect_default_branch: z
    .boolean()
    .nullish()
    .describe("Treat the default branch as protected, and never push it."),
  one_session_per_stack: z
    .boolean()
    .nullish()
    .describe(
      "Send an agent asking for a session on another session's stack layer to that session. On when absent.",
    ),
  release_note_patterns: z
    .array(ReleaseNotePatternConfig)
    .describe(
      "Glob-driven release-note patterns surfaced on the session home screen.",
    ),
  simulator_deeplinks: z
    .array(SimulatorDeeplinkConfig)
    .describe(
      'Deep links surfaced as a dropdown on the runtime toolbar\'s "Link" button.',
    ),
  auto_fetch_minutes: z
    .number()
    .nullish()
    .describe(
      "Minutes between background `git fetch --prune` runs. 0 or absent disables it.",
    ),
  llm: ArgusLlmConfig.nullish().describe(
    "Project-level default LLM runner + model.",
  ),
  tools: z
    .object({ disabled: z.array(z.string()).optional() })
    .nullish()
    .describe("Tools disabled for everyone working on this project."),
  automations: ProjectAutomationConfig.nullish().describe(
    "How far Argus automations may go in this repo.",
  ),
  worktree_pool: WorktreePoolConfig.nullish().describe(
    "Reusable worktree folders, and the ignored build caches kept across sessions.",
  ),
  disk_cleanup: DiskCleanupConfig.nullish().describe(
    "Build output in this project's worktree folders that disk cleanup may delete.",
  ),
});
export type ArgusConfig = z.infer<typeof ArgusConfig>;

/**
 * Per-developer, per-project preferences, stored in the user's home
 * directory rather than the repo.
 */
/** A project's effective config and where its top-level keys come from. */
export const ProjectConfig = z.object({
  /** The effective config, in `.argus.json` format. */
  config: z.record(z.string(), z.unknown()),
  /** Whether the repo has a checked-in `.argus.json`. */
  repo_file: z.boolean(),
  /** Top-level keys the checked-in `.argus.json` sets. */
  repo_keys: z.array(z.string()),
  /** Top-level keys stored on this machine, layered over the repo's. */
  host_keys: z.array(z.string()),
});
export type ProjectConfig = z.infer<typeof ProjectConfig>;

export const UserProjectSettings = z.object({
  branch_prefix: z
    .string()
    .optional()
    .describe(
      "Required prefix applied to newly created branches. Empty disables it.",
    ),
  archived_branches: z
    .array(z.string())
    .optional()
    .describe(
      "Branch names hidden from the sidebar Branches list. Git is untouched.",
    ),
  pinned_branches: z
    .array(z.string())
    .optional()
    .describe("Branch names pinned for quick access."),
  suppress_lfs_warning: z
    .boolean()
    .optional()
    .describe("Hide git-lfs warning banners for this project."),
  worktrees_base_dir: z
    .string()
    .optional()
    .describe("Base directory this project's worktrees are created in."),
  automation_worktrees_base_dir: z
    .string()
    .optional()
    .describe(
      "Base directory automation worktrees are created in for this project.",
    ),
  previous_worktrees_roots: z
    .array(z.string())
    .optional()
    .describe(
      "Roots worktrees used to live under, kept visible until moved or deleted.",
    ),
});
export type UserProjectSettings = z.infer<typeof UserProjectSettings>;
