/**
 * Machine-local app settings stored at `~/.argus/app-settings.json`.
 *
 * Holds preferences that need to be readable from the main process (so they
 * can affect how subprocesses are spawned) and persisted across app restarts.
 * Per-developer; never written into the repository.
 */

import type { AutonomyLevel } from "../automation/models";
import type { McpServers } from "../mcp/userConfig";
import type {
  NewAgentWorkspace,
  RunnerUpdateMode,
  StarPromptProgress,
  UsageModelFilter,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { emitPrefsChanged } from "../prefsChanged";
import { invalidateWorktreeLocationCache } from "../session/worktreeRootCache";

const SCHEMA_VERSION = 1;

export interface AppSettings {
  /**
   * Base directory new worktrees are created in, for every project that does
   * not set its own. Absent means `<argusHome>/worktrees`.
   */
  worktrees_base_dir?: string;
  /**
   * Base directory worktrees opened by automations are created in. Automations
   * produce far more worktrees than anyone merges, so they can be sent to a
   * roomier drive. Absent falls through to `worktrees_base_dir`.
   */
  automation_worktrees_base_dir?: string;
  /**
   * The folder Clone Repository offers first; set to the last one cloned
   * into. Absent means the folder most projects sit in, else `~/Developer`.
   */
  clone_parent_dir?: string;
  /** Sweep stale worktrees on a schedule. Off by default. */
  worktree_cleanup_enabled?: boolean;
  /** Days after merging, or the pull request closing, before cleanup. Defaults to 7; 0 never. */
  worktree_cleanup_landed_days?: number;
  /** Days without commits or agent activity before cleanup. Defaults to 30; 0 never. */
  worktree_cleanup_idle_days?: number;
  /** Total worktree size to stay under, in GB. 0 or unset is no cap. */
  worktree_cleanup_max_gb?: number;
  /** Released worktree folders kept for reuse, per project. Defaults to 4; 0 removes every released worktree. */
  worktree_pool_max_free?: number;
  /** Days a released worktree folder waits for reuse before it is removed. Defaults to 14; 0 never. */
  worktree_pool_idle_days?: number;
  /** Reclaim unowned build output on a schedule. On by default. */
  disk_cleanup_enabled?: boolean;
  /** Days idle before a fully pushed session is paused; 0 never. Default 7. */
  auto_pause_idle_days?: number;
  /**
   * App-level default LLM picked in Settings. Mirrored here from the renderer
   * so sessions created outside the UI (MCP, remote) resolve the same runner.
   */
  default_llm?: { model?: string | null; runner?: string | null };
  /** User-defined MCP servers merged into every spawned agent. */
  mcp_servers?: McpServers;
  /**
   * Auto-updater feed channel. `latest` is the public production feed; `beta`
   * subscribes to in-development builds cut from `main`. Defaults to `latest`.
   * Mirrored to/from the renderer settings store. Alpha builds (one-off
   * builds from any branch) are not subscribable here — they're installed
   * manually from the GitHub release page by repo collaborators.
   */
  updater_channel?: "beta" | "latest";
  /**
   * Headless server only: install a downloaded update and restart as soon as
   * no agent is running. Off by default — a mini restarting unprompted is a
   * surprise. Toggled from the server's tray menu.
   */
  server_auto_install_updates?: boolean;
  /**
   * Master kill-switch for the automation scheduler. When false no automation
   * fires on its clock; manual runs still work. Defaults to true — the
   * automations shipped with Argus are seeded disabled, so nothing runs until
   * you turn one on.
   */
  automations_enabled?: boolean;
  /**
   * Master switch for teammates acting on their own: their duties' triggers and
   * their Slack and Linear mentions. Talking to one in the app always works.
   * Defaults to true.
   */
  teammates_enabled?: boolean;
  /**
   * Turns after which opening a teammate starts a fresh conversation instead
   * of piling onto the newest one. Defaults to 200.
   */
  teammate_thread_rollover_turns?: number;
  /** Claude model the Argus assistant runs on. Absent lets Claude Code pick. */
  assistant_model?: string;
  /**
   * Where an agent started from a project's home works by default, for every
   * project whose settings don't say. Defaults to `current`.
   */
  new_agent_workspace?: NewAgentWorkspace;
  /**
   * Suggest replies after an agent's turn ends, from its last message, using
   * a small model. Defaults to true.
   */
  follow_up_suggestions?: boolean;
  /**
   * Give Claude Code agents the Artifact tools, which publish pages to
   * claude.ai. Defaults to true; the CLI leaves them off for `--print` runs.
   */
  claude_artifacts?: boolean;
  /** Show the app an MCP tool ships under its call in the chat. Defaults to true. */
  mcp_apps?: boolean;
  /**
   * Stream an agent's reply to clients as it is written. Defaults to true;
   * off, Claude Code runs without `--include-partial-messages`.
   */
  stream_agent_replies?: boolean;
  /**
   * How drafted commit messages and pull requests are styled: the repository's
   * recent subjects and CLAUDE.md/AGENTS.md, or `commit_message_instructions`.
   * Defaults to `conventions`.
   */
  commit_message_style?: "conventions" | "custom";
  /** The user's own rules for drafted commit messages and pull requests. */
  commit_message_instructions?: string;
  /**
   * How many warm agents the host keeps for the sessions clients show, so a
   * start there skips the CLI's spawn. Each is a live `claude` plus its MCP
   * servers. 0 turns warming off; defaults to 1.
   */
  warm_agents?: number;
  /**
   * Minutes an agent sits idle before the host lets its process go; the next
   * message resumes the conversation. 0 never pauses; defaults to 60.
   */
  agent_idle_timeout_minutes?: number;
  /**
   * Models Usage counts or leaves out, matched on the model id before any
   * price mapping. Absent counts every model.
   */
  usage_model_filter?: UsageModelFilter;
  /**
   * Screen Argus opens on. `home` is the project picker; `inbox` is the
   * briefing. Defaults to `home` — the inbox only earns the launch slot once
   * automations are actually producing proposals.
   */
  launch_route?: "home" | "inbox";
  /** Move a Linear issue to started when a session starts from it. Defaults to true. */
  linear_mark_started?: boolean;
  /**
   * When to comment on a session's Linear issue with a summary and simulator
   * screenshots. Defaults to `pr`.
   */
  linear_report?: "merge" | "off" | "pr";
  /**
   * App-wide cap on how far any automation may go. Unset or null means no
   * cap — the automation's own level stands. A repo can cap it lower, never
   * higher.
   */
  default_autonomy?: AutonomyLevel | null;
  /**
   * Ceiling on auto-started automation sessions running at once, across every
   * automation. Defaults to 3.
   */
  max_concurrent_automation_sessions?: number;
  /** Spend automations may reach in a day, in USD. 0 or unset = no budget. */
  automation_daily_budget_usd?: number;
  /**
   * Extra shell commands a read-only automation may run, on top of the
   * built-in reads. A bare command (`conductor`) or a prefix (`gh pr list`);
   * a prefix must match from the start of the command.
   *
   * Machine-local on purpose. A project cannot widen this — a repo granting
   * itself `curl` would be authorising itself.
   */
  automation_allowed_commands?: string[];
  /**
   * Extra tools a read-only automation may call, by exact name, e.g.
   * `mcp__argus__trigger_run`. Same reasoning as the commands list.
   */
  automation_allowed_tools?: string[];
  /**
   * Master kill-switch for phone remote access. When false (default) the local
   * gateway + tunnel stay down and pairing is refused.
   */
  remote_enabled?: boolean;
  // Tunnels an earlier version let the user configure. Nothing sets them any
  // more: they keep an existing tunnel running on a computer with nothing to
  // replace it, and are cleared once the account's managed tunnel is up.
  remote_provider?: "cloudflare" | "none" | "tailscale";
  remote_tailscale_enabled?: boolean;
  remote_cloudflare_enabled?: boolean;
  remote_tunnel_mode?: "quick" | "token";
  remote_tunnel_token?: string;
  remote_public_url?: string;
  /**
   * Mirror notifications to paired devices even while the Argus window is
   * focused. Off by default — otherwise your phone buzzes for every agent you
   * are already watching on screen.
   */
  remote_notify_when_focused?: boolean;
  /** Banners on this computer when an agent needs you. On by default. */
  notify_needs_you?: boolean;
  /** Banners on this computer when an agent finishes. On by default. */
  notify_finished?: boolean;
  /** Banners on this computer when a teammate writes in your chat with it. On by default. */
  notify_teammate_messages?: boolean;
  /**
   * Warn once per usage window when a plan limit reaches this percent, as a
   * needs-you alert. 0 turns it off; unset means 90.
   */
  usage_warning_percent?: number;
  /**
   * Serve the web client to browsers that connect straight over the local
   * network. Off by default: that page travels as plain http, so anyone on the
   * same network could tamper with it.
   */
  remote_lan_web_client?: boolean;
  /**
   * While remote access is on, keep this Mac from sleeping on power — lid
   * closed included — so paired devices can still reach it. On by default.
   */
  remote_keep_awake?: boolean;
  /**
   * Serve Argus's MCP server on the gateway to clients that sign in over
   * OAuth. Off by default; each client is still approved on this computer.
   */
  remote_mcp_enabled?: boolean;
  // Preferences both desktop apps (Electron and Argus for Mac) read and
  // write, so switching apps keeps them.
  theme?: "dark" | "light" | "system";
  /** Accent and surface tint layered on the scheme. Absent means muted. */
  color_theme?:
    | "amber"
    | "ember"
    | "grove"
    | "iris"
    | "muted"
    | "ocean"
    | "rose";
  /** Pull chats run with the plain Claude Code CLI into project history. On by default. */
  import_cli_chats?: boolean;
  /** Give iOS simulators the Mac's keyboard layout when Argus drives them. On by default. */
  simulator_match_keyboard_layout?: boolean;
  /** Keep finished agent chats in each project's chat history. On by default. */
  save_chat_history?: boolean;
  /** What quitting does to running agents. Defaults to `ask`; a host that can't ask keeps them. */
  quit_with_agents_running?: "ask" | "keep" | "stop";
  /** Display size. */
  ui_scale?: "default" | "large" | "larger" | "small" | "smaller";
  /** Permission mode for agents started without one. */
  default_permission_mode?: "ask" | "auto" | "plan" | "review" | "trusted";
  custom_editors?: { id: string; name: string; command: string }[];
  /** Name shown to guests in huddles this machine hosts. */
  huddle_display_name?: string;
  /** Telemetry consent; the host applies it at boot, before any UI attaches. */
  telemetry_mode?: "full" | "presence";
  /** Changed files as a flat list or a tree. */
  git_file_view?: "flat" | "tree";
  git_diff_layout?: "split" | "unified";
  git_ignore_whitespace?: boolean;
  /** Ask once, after a few finished agent turns, to star Argus on GitHub. Defaults to true. */
  star_prompt?: boolean;
  /** The host's count of finished turns and answers behind the star prompt. */
  star_prompt_progress?: StarPromptProgress;
  /** Check agent CLIs for updates (`check`), also install them (`auto`), or never. Defaults to `check`. */
  runner_update_mode?: RunnerUpdateMode;
  /** The newest version dismissed per runner id; hidden until a newer one comes out. */
  runner_updates_dismissed?: Record<string, string>;
}

interface AppSettingsFile {
  version: number;
  settings: AppSettings;
}

function filePath(): string {
  return path.join(argusHomeDir(), "app-settings.json");
}

/** Holds the legacy tunnel token; files written before 0600 are tightened once. */
let modeCheckedFor: string | null = null;

function readFile(): AppSettingsFile {
  const empty: AppSettingsFile = { version: SCHEMA_VERSION, settings: {} };
  if (modeCheckedFor !== filePath()) {
    modeCheckedFor = filePath();
    try {
      fs.chmodSync(modeCheckedFor, 0o600);
    } catch {
      // Not written yet.
    }
  }

  let raw: string;
  try {
    raw = fs.readFileSync(filePath(), "utf8");
  } catch {
    return empty;
  }

  try {
    const parsed = JSON.parse(raw) as AppSettingsFile;
    if (parsed.version !== SCHEMA_VERSION || !parsed.settings) {
      return empty;
    }

    return parsed;
  } catch (e) {
    warn("Failed to parse app-settings.json:", e);

    return empty;
  }
}

function writeFile(file: AppSettingsFile): void {
  const target = filePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });

  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(file, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  // `mode` only applies when the file is created; a stale tmp keeps its own.
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, target);
}

export function loadAppSettings(): AppSettings {
  return readFile().settings;
}

export function saveAppSettings(settings: AppSettings): AppSettings {
  const file = readFile();
  file.settings = { ...file.settings, ...settings };
  writeFile(file);
  // The app-wide base dir feeds every project's resolved worktree root.
  invalidateWorktreeLocationCache();
  emitPrefsChanged({ settings: Object.keys(settings) });

  return file.settings;
}

/**
 * Folds the retired `default_model` into `default_llm.model`, which only takes
 * it when no model is set there yet.
 */
export function migrateLegacyDefaultModel(): void {
  const file = readFile();
  const settings: AppSettings & { default_model?: unknown } = {
    ...file.settings,
  };
  if (!("default_model" in settings)) {
    return;
  }
  const legacy =
    typeof settings.default_model === "string"
      ? settings.default_model.trim()
      : "";
  delete settings.default_model;
  if (legacy && !settings.default_llm?.model?.trim()) {
    settings.default_llm = { ...settings.default_llm, model: legacy };
  }
  writeFile({ ...file, settings });
}

/** App-level MCP servers, normalised to an empty object if absent. */
export function loadAppMcpServers(): McpServers {
  const servers = loadAppSettings().mcp_servers;
  if (!servers || typeof servers !== "object") {
    return {};
  }

  return servers;
}
