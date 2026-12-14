import { z } from "zod";
import { TOOL_IDS } from "../commands/spec";
import { AutonomyLevel } from "./automations";
import { RunnerUpdateMode } from "./runnerUpdates";
import { NewAgentWorkspace } from "./sessions";
import { StarPromptProgress } from "./starPrompt";
import { UsageModelFilter } from "./usage";

/** Colour theme presets; ids match `html[data-color-theme]` in Peacock. */
export const ColorTheme = z.enum([
  "amber",
  "ember",
  "grove",
  "iris",
  "muted",
  "ocean",
  "rose",
]);
export type ColorTheme = z.infer<typeof ColorTheme>;

/** Machine-local app settings persisted in `~/.argus/app-settings.json`. */
export const AppSettings = z.object({
  worktrees_base_dir: z
    .string()
    .optional()
    .describe(
      "Base directory new worktrees are created in, for every project that does not set its own. Absent means `<argusHome>/worktrees`.",
    ),
  automation_worktrees_base_dir: z
    .string()
    .optional()
    .describe(
      "Base directory worktrees opened by automations are created in. Absent falls through to `worktrees_base_dir`.",
    ),
  clone_parent_dir: z
    .string()
    .optional()
    .describe(
      "The folder Clone Repository offers first; set to the last one cloned into. Absent means the folder most projects sit in, else `~/Developer`.",
    ),
  worktree_cleanup_enabled: z
    .boolean()
    .optional()
    .describe("Sweep stale worktrees on a schedule. Off by default."),
  worktree_cleanup_landed_days: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Days after merging, or the pull request closing, before cleanup. Defaults to 7; 0 never.",
    ),
  worktree_cleanup_idle_days: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Days without commits or agent activity before cleanup. Defaults to 30; 0 never.",
    ),
  worktree_cleanup_max_gb: z
    .number()
    .min(0)
    .optional()
    .describe(
      "Total worktree size to stay under, in GB. 0 or unset is no cap.",
    ),
  worktree_pool_max_free: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Released worktree folders kept for reuse, per project. Defaults to 4; 0 removes every released worktree.",
    ),
  worktree_pool_idle_days: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Days a released worktree folder waits for reuse before it is removed. Defaults to 14; 0 never.",
    ),
  auto_pause_idle_days: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Days without activity before a session whose work is all on the remote is paused, its folder removed. Defaults to 7; 0 never.",
    ),
  disk_cleanup_enabled: z
    .boolean()
    .optional()
    .describe("Reclaim unowned build output on a schedule. On by default."),
  default_llm: z
    .object({
      model: z.string().nullish(),
      runner: z.string().nullish(),
    })
    .optional()
    .describe(
      "App-level default LLM picked in Settings, mirrored for the host.",
    ),
  mcp_servers: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .optional()
    .describe("User-defined MCP servers merged into every spawned agent."),
  mcp_apps: z
    .boolean()
    .optional()
    .describe(
      "Show the app an MCP tool ships under its call in the chat. Defaults to true.",
    ),
  updater_channel: z
    .enum(["beta", "latest"])
    .optional()
    .describe(
      "Auto-updater feed channel. `latest` is the public production feed; `beta` subscribes to in-development builds cut from `main`. Defaults to `latest`.",
    ),
  server_auto_install_updates: z
    .boolean()
    .optional()
    .describe(
      "Headless server only: install a downloaded update and restart as soon as no agent is running. Off by default.",
    ),
  automations_enabled: z
    .boolean()
    .optional()
    .describe(
      "Master switch for the automation scheduler. Defaults to true; manual runs work regardless.",
    ),
  teammates_enabled: z
    .boolean()
    .optional()
    .describe(
      "Master switch for teammates' duties and mentions. Defaults to true.",
    ),
  assistant_model: z
    .string()
    .optional()
    .describe(
      "Claude model the Argus assistant runs on, e.g. `claude-sonnet-5-5`. Absent lets Claude Code pick.",
    ),
  teammate_thread_rollover_turns: z
    .number()
    .int()
    .min(20)
    .max(1000)
    .optional()
    .describe(
      "Turns before a teammate's newest conversation is left for a fresh one. Defaults to 200.",
    ),
  new_agent_workspace: NewAgentWorkspace.optional().describe(
    "Where an agent started from a project's home works by default, for every project whose settings don't say. Defaults to `current`.",
  ),
  follow_up_suggestions: z
    .boolean()
    .optional()
    .describe(
      "Suggest replies after a turn ends, from the agent's last message. Defaults to true.",
    ),
  claude_artifacts: z
    .boolean()
    .optional()
    .describe(
      "Let Claude Code agents publish and open claude.ai Artifacts. Defaults to true.",
    ),
  stream_agent_replies: z
    .boolean()
    .optional()
    .describe(
      "Show an agent's reply as it is written, not only once it's whole. Defaults to true.",
    ),
  commit_message_style: z
    .enum(["conventions", "custom"])
    .optional()
    .describe(
      "Style drafted commit messages and PRs follow. Defaults to `conventions`.",
    ),
  commit_message_instructions: z
    .string()
    .optional()
    .describe("The user's own rules, used when the style is `custom`."),
  warm_agents: z
    .number()
    .int()
    .min(0)
    .max(2)
    .optional()
    .describe(
      "Warm agents kept ready for the sessions clients show, 0 for none. Defaults to 1.",
    ),
  agent_idle_timeout_minutes: z
    .number()
    .int()
    .min(0)
    .max(1440)
    .optional()
    .describe(
      "Minutes an agent sits idle before its process is let go until the next message; 0 never pauses. Defaults to 60.",
    ),
  usage_model_filter: UsageModelFilter.optional().describe(
    "Models Usage counts or leaves out. Absent counts every model.",
  ),
  launch_route: z
    .enum(["home", "inbox"])
    .optional()
    .describe(
      "Screen Argus opens on: the project picker, or the inbox. Defaults to home.",
    ),
  linear_mark_started: z
    .boolean()
    .optional()
    .describe(
      "Move a Linear issue to its team's started state when a session starts from it. Defaults to true.",
    ),
  linear_report: z
    .enum(["off", "pr", "merge"])
    .optional()
    .describe(
      "When to comment on a session's Linear issue with a summary and screenshots. Defaults to `pr`.",
    ),
  default_autonomy: AutonomyLevel.nullish().describe(
    "App-wide cap on how far any automation may go. Unset or null means no cap — the automation's own level stands. A project can cap it lower, never higher.",
  ),
  max_concurrent_automation_sessions: z
    .number()
    .optional()
    .describe(
      "Auto-started automation sessions allowed at once. Defaults to 3.",
    ),
  automation_daily_budget_usd: z
    .number()
    .optional()
    .describe(
      "Spend automations may reach in a day, in USD. 0 or unset = no budget.",
    ),
  automation_allowed_commands: z
    .array(z.string())
    .optional()
    .describe(
      "Extra shell commands a read-only automation may run, beyond the built-in reads. A bare command or a prefix. Machine-local: a project cannot widen it, or a repo could authorise itself.",
    ),
  automation_allowed_tools: z
    .array(z.string())
    .optional()
    .describe("Extra tools a read-only automation may call, by exact name."),
  remote_enabled: z
    .boolean()
    .optional()
    .describe(
      "Master kill-switch for phone remote access. When false (default) the local gateway + tunnel stay down and pairing is refused.",
    ),
  // Tunnels an earlier version let the user configure. No longer settable:
  // read only to keep one running until the managed tunnel replaces it.
  remote_provider: z
    .enum(["cloudflare", "none", "tailscale"])
    .optional()
    .describe("Legacy tunnel provider; read only."),
  remote_tailscale_enabled: z
    .boolean()
    .optional()
    .describe("Legacy Tailscale tunnel switch; read only."),
  remote_cloudflare_enabled: z
    .boolean()
    .optional()
    .describe("Legacy Cloudflare tunnel switch; read only."),
  remote_tunnel_mode: z
    .enum(["quick", "token"])
    .optional()
    .describe("Legacy tunnel mode; read only."),
  remote_tunnel_token: z
    .string()
    .optional()
    .describe("Legacy tunnel token; read only."),
  remote_public_url: z
    .string()
    .optional()
    .describe("Legacy public tunnel URL; read only."),
  remote_notify_when_focused: z
    .boolean()
    .optional()
    .describe(
      "Mirror notifications to paired devices even while the Argus window is focused. Off by default.",
    ),
  notify_needs_you: z
    .boolean()
    .optional()
    .describe(
      "Banners on this computer when an agent needs you (prompts, questions, plans, failures). On by default.",
    ),
  notify_finished: z
    .boolean()
    .optional()
    .describe(
      "Banners on this computer when an agent finishes. On by default.",
    ),
  notify_teammate_messages: z
    .boolean()
    .optional()
    .describe(
      "Banners on this computer when a teammate writes in your chat with it. On by default.",
    ),
  usage_warning_percent: z
    .number()
    .int()
    .min(0)
    .max(100)
    .optional()
    .describe(
      "Warn once per window when a plan limit reaches this percent; 0 turns it off. 90 by default.",
    ),
  remote_lan_web_client: z
    .boolean()
    .optional()
    .describe(
      "Serve the web client to direct local-network browsers. Off by default.",
    ),
  remote_keep_awake: z
    .boolean()
    .optional()
    .describe(
      "Keep the Mac from sleeping on power while remote access is on. On by default.",
    ),
  remote_mcp_enabled: z
    .boolean()
    .optional()
    .describe(
      "Serve Argus's MCP server to outside clients over OAuth. Off by default.",
    ),
  // Preferences both desktop apps (Electron and Argus for Mac) read and write.
  theme: z
    .enum(["dark", "light", "system"])
    .optional()
    .describe(
      "Light or dark appearance, or follow the system. Defaults to system.",
    ),
  color_theme: ColorTheme.optional().describe(
    "Accent and surface tint layered on the scheme. Absent means muted.",
  ),
  simulator_match_keyboard_layout: z
    .boolean()
    .optional()
    .describe(
      "Give iOS simulators the Mac's keyboard layout when Argus drives them. On by default.",
    ),
  import_cli_chats: z
    .boolean()
    .optional()
    .describe(
      "Pull chats run with the plain Claude Code CLI into project history. On by default.",
    ),
  save_chat_history: z
    .boolean()
    .optional()
    .describe(
      "Keep finished agent chats in each project's chat history. On by default.",
    ),
  quit_with_agents_running: z
    .enum(["ask", "keep", "stop"])
    .optional()
    .describe("What quitting does to running agents. Defaults to `ask`."),
  ui_scale: z
    .enum(["default", "large", "larger", "small", "smaller"])
    .optional()
    .describe("Display size."),
  default_permission_mode: z
    .enum(["ask", "auto", "plan", "review", "trusted"])
    .optional()
    .describe("Permission mode for agents started without one."),
  custom_editors: z
    .array(z.object({ id: z.string(), name: z.string(), command: z.string() }))
    .optional()
    .describe(
      "Extra editors offered by Open In, each a name and a shell command.",
    ),
  huddle_display_name: z
    .string()
    .optional()
    .describe("Name shown to guests in huddles this machine hosts."),
  telemetry_mode: z
    .enum(["full", "presence"])
    .optional()
    .describe("Telemetry consent; the host applies it at boot."),
  git_file_view: z
    .enum(["flat", "tree"])
    .optional()
    .describe("Changed files as a flat list or a tree."),
  git_diff_layout: z
    .enum(["split", "unified"])
    .optional()
    .describe("Diffs side by side or in one column."),
  git_ignore_whitespace: z
    .boolean()
    .optional()
    .describe("Hide whitespace-only changes in diffs."),
  star_prompt: z
    .boolean()
    .optional()
    .describe(
      "Ask once, after a few finished agent turns, to star Argus on GitHub. Defaults to true.",
    ),
  star_prompt_progress: StarPromptProgress.optional().describe(
    "The host's count of finished turns and answers behind the star prompt.",
  ),
  runner_update_mode: RunnerUpdateMode.optional().describe(
    "Check installed agent CLIs for updates at launch and every few hours (`check`), also install them (`auto`), or never (`off`). Defaults to `check`.",
  ),
  runner_updates_dismissed: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      "The newest version dismissed per runner id; hidden until a newer one comes out.",
    ),
});
export type AppSettings = z.infer<typeof AppSettings>;

export const DependencySeverity = z.enum(["optional", "required"]);
export type DependencySeverity = z.infer<typeof DependencySeverity>;

/** `NodeJS.Platform`, spelled out so the wire does not depend on Node types. */
export const HostOsPlatform = z.enum([
  "aix",
  "android",
  "cygwin",
  "darwin",
  "freebsd",
  "haiku",
  "linux",
  "netbsd",
  "openbsd",
  "sunos",
  "win32",
]);
export type HostOsPlatform = z.infer<typeof HostOsPlatform>;

export const DependencyStatus = z.object({
  /** Machine-readable id, e.g. "claude". */
  id: z.string(),
  /** User-facing name, e.g. "Claude Code CLI". */
  name: z.string(),
  /** What this dep unlocks — shown in the "missing" message. */
  purpose: z.string(),
  /** `required` deps break core functionality; `optional` deps gate a feature. */
  severity: DependencySeverity,
  installed: z.boolean(),
  /** Platforms where this dep is relevant. */
  platforms: z.array(HostOsPlatform),
  /** Resolved absolute path, when installed. */
  resolvedPath: z.string().optional(),
  /** Installation hint to show when missing. */
  hint: z.string(),
});
export type DependencyStatus = z.infer<typeof DependencyStatus>;

export const DependencyReport = z.object({
  dependencies: z.array(DependencyStatus),
  missingRequired: z.number(),
  missingOptional: z.number(),
  /** Platform the checks ran on — the UI tailors wording to it. */
  platform: HostOsPlatform,
});
export type DependencyReport = z.infer<typeof DependencyReport>;

export const EditorDescriptor = z.object({
  id: z.string(),
  name: z.string(),
  available: z.boolean(),
});
export type EditorDescriptor = z.infer<typeof EditorDescriptor>;

/** The user's per-tool enable map; absent tools use their default. */
export const EnabledTools = z.partialRecord(z.enum(TOOL_IDS), z.boolean());
export type EnabledTools = z.infer<typeof EnabledTools>;

export const ConductorStatus = z.object({
  /** Version pinned by the user, or null when using the bundled default. */
  overrideVersion: z.string().nullable(),
  /** Version currently resolved for invocations (override when ready, else bundled). */
  activeVersion: z.string().nullable(),
  /** Version baked into this app build. */
  bundledVersion: z.string().nullable(),
  state: z.enum(["error", "idle", "installing", "ready"]),
  error: z.string().nullable(),
});
export type ConductorStatus = z.infer<typeof ConductorStatus>;

/** A store the host seals with its secret storage. */
export const SecretStoreId = z.enum(["mcp_tokens", "remote_devices"]);
export type SecretStoreId = z.infer<typeof SecretStoreId>;

export const TelemetryMode = z.enum(["full", "presence"]);
export type TelemetryMode = z.infer<typeof TelemetryMode>;

export const TelemetryInit = z.object({
  /** Anonymous install id. */
  distinctId: z.string(),
  mode: TelemetryMode,
  /** False when no PostHog key is baked into the build. */
  configured: z.boolean(),
  appVersion: z.string(),
});
export type TelemetryInit = z.infer<typeof TelemetryInit>;
