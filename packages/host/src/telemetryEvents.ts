/**
 * Typed catalog of every telemetry event Argus sends to PostHog.
 *
 * Adding a new event:
 *   1. Add a row to {@link EventMap} below.
 *   2. Document it in `docs/telemetry-events.md`.
 *   3. Call `capture("event_name", { ... })` from the host service that does
 *      the work.
 *
 * Mismatched names or props now fail typecheck instead of silently shipping
 * to PostHog with the wrong shape.
 *
 * Two events bypass this catalog because they have bespoke prop schemas
 * (PostHog magic keys, $set_once, scrubbed stack traces): `$exception` is sent
 * via `captureException`, `user_feedback` via `captureFeedback`. Don't add
 * them here.
 */

// Inlined rather than imported so this module stays a dependency-free leaf.
type SessionKind =
  | "assistant"
  | "automation_host"
  | "project_root"
  | "scratch_pad"
  | "worktree";
type MergePhase = "attempt" | "continue";
/** Mirrors `ComposerDraftClient` in `@argus/remote-protocol`, plus `unknown`. */
type ComposerDraftClientKind =
  | "android"
  | "ios"
  | "ipad"
  | "linux"
  | "mac"
  | "unknown"
  | "web"
  | "windows";
/** Mirrors `ProjectColor` in `@argus/remote-protocol`. */
type ProjectColor =
  | "amber"
  | "blue"
  | "cyan"
  | "green"
  | "orange"
  | "pink"
  | "red"
  | "teal"
  | "violet"
  | "yellow";
/** Mirrors `ProjectFolderIcon` in `@argus/remote-protocol`. */
type ProjectFolderIcon =
  | "bolt"
  | "book"
  | "briefcase"
  | "code"
  | "flask"
  | "globe"
  | "heart"
  | "house"
  | "paintbrush"
  | "phone"
  | "server"
  | "star";
/** Mirrors `PauseRefusalReason` in `@argus/remote-protocol`. */
type PauseRefusalReason =
  | "agent_running"
  | "already_paused"
  | "detached"
  | "fetch_failed"
  | "in_transition"
  | "linked_repo"
  | "no_upstream"
  | "not_ready"
  | "not_worktree"
  | "operation_in_progress"
  | "running"
  | "unavailable"
  | "uncommitted"
  | "unpushed"
  | "untracked"
  | "upstream_gone";
/** Mirrors `EasFailure` in `services/deviceHosts/eas/credential.ts`. */
type EasFailure =
  | "api"
  | "auth_rejected"
  | "cancelled"
  | "invalid_credential"
  | "ledger"
  | "limit"
  | "network"
  | "no_app"
  | "no_credential"
  | "not_enabled"
  | "session_ended"
  | "stream"
  | "timeout";
type MergeAbortKind = "merge" | "rebase";
type MergeStrategy = "keep" | "squash";
type LspLanguage =
  | "c"
  | "css"
  | "go"
  | "html"
  | "json"
  | "kotlin"
  | "python"
  | "ruby"
  | "rust"
  | "swift"
  | "typescript"
  | "yaml";

/**
 * Events are alphabetized (lint enforces this). Group by prefix when adding:
 * `agent_*`, `app_*`, `feedback_*`, `onboarding_*`, `session_*`,
 * `telemetry_*`.
 */
/** Built-in runners by id; a user's own runner is just `custom`, an ACP Registry one `registry`. */
export const TELEMETRY_RUNNERS = [
  "claude-code",
  "codex",
  "gemini",
  "antigravity",
  "kiro",
  "opencode",
  "cursor",
  "grok",
  "fx",
  "copilot",
  "qwen",
  "kimi",
  "goose",
  "droid",
  "deepseek",
  "mimo",
] as const;
/** What asked for a project's session list: an app, an agent's `refresh_sessions`, or a tool that didn't recognise a session. */
export type SessionListTrigger = "listing" | "mcp_lookup" | "mcp_refresh";

/** How a runner's CLI was installed, mirroring `RunnerInstallMethod`. */
export type RunnerInstallMethod =
  | "bun"
  | "homebrew"
  | "native"
  | "npm"
  | "pnpm";

export type TelemetryRunner =
  | (typeof TELEMETRY_RUNNERS)[number]
  | "custom"
  | "registry";

export interface EventMap {
  account_join_resolved: {
    action: "approved" | "denied";
    approver: "host";
    subject: "device" | "host";
    surface: "app" | "server_tray" | "terminal";
    /** The approved member's app; absent on denials. */
    subject_app?: "argus" | "other" | "proteus";
  };
  account_link_failed: {
    stage:
      | "already_member"
      | "claim_timeout"
      | "denied"
      | "network"
      | "sas_rejected"
      | "start"
      | "verify";
  };
  account_link_started: {
    surface: "cli" | "electron" | "mac" | "menubar" | "paired" | "server_tray";
  };
  account_linked: {
    app: "argus" | "other" | "proteus";
    first_member: boolean;
    kind: "computer" | "host";
    via: "app" | "browser" | "host" | "local" | "paired" | "resumed";
  };
  account_log_rejected: {
    reason:
      | "bad_signature"
      | "fork"
      | "malformed"
      | "sas_mismatch"
      | "unknown_signer"
      | "web_approver";
  };
  account_member_renamed: { role: "device" | "host" };
  account_member_revoked: {
    role: "device" | "host";
    source: "local" | "log" | "sync";
  };
  account_reset_seen: { action: "dismissed" | "unlinked" };
  account_push_sent: {
    outcome: "delivered" | "failed" | "refused" | "unregistered";
  };
  account_tunnel_switched: {
    on: boolean;
    surface: "server_tray" | "terminal";
  };
  agent_exited: {
    duration_ms: number;
    exit_code: number;
    success: boolean;
    tool_uses: number;
    turns_completed: number;
  };
  agent_interrupted: undefined;
  /** An agent without HTTP MCP started; its HTTP servers went over the stdio bridge. */
  agent_mcp_bridged: {
    /** `unavailable`: no bridge script was found, so the servers were skipped. */
    outcome: "bridged" | "unavailable";
    runner: TelemetryRunner;
    servers: number;
  };
  agent_mcp_server_acted: {
    action: "disable" | "enable" | "finish_sign_in" | "reconnect" | "sign_in";
    success: boolean;
  };
  agent_paused: {
    /** It had a conversation to resume, rather than never having been used. */
    had_turns: boolean;
    idle_bucket: "<30m" | "1-4h" | "4h+" | "30-60m";
  };
  agent_woken: {
    /** What needed the process back. */
    trigger: "effort" | "mcp" | "message" | "mode" | "model";
    success: boolean;
    duration_bucket: "<1s" | "1-3s" | "3-10s" | "10s+";
  };
  /** A subagent's worktree, when the session that made it was deleted: gone with it, or kept on its own. */
  spawned_worktree_settled: { outcome: "deleted" | "kept" };
  /** The agent took a turn nobody sent it, and why. */
  agent_self_started: {
    reason: "agent" | "command" | "message" | "other" | "scheduled" | "task";
  };
  agent_pinned: {
    action: "pin" | "unpin";
    /** A live agent, or a saved chat whose agent is gone. */
    target: "agent" | "saved_chat";
    /** The desktop's IPC, or a gateway client (phone, Mac app, web). */
    via: "ipc" | "remote";
  };
  chat_exported: {
    format: "json" | "markdown";
    /** A live agent's chat, or one saved to history. */
    source: "history" | "live";
    via: "ipc" | "remote";
  };
  /** A client asked for a chat image by sha256 and the host couldn't serve it. */
  chat_image_fetch_failed: {
    reason: "invalid_sha" | "not_found";
    /** The `chat_image_get` command, or `agents.chat_image` from an app. */
    via: "ipc" | "remote";
  };
  /** The host served an image an agent showed in its message by path (once per fetch, not per piece or recheck). */
  local_image_served: {
    /** The `local_image_get` command, or `agents.local_image` from an app. */
    via: "ipc" | "remote";
  };
  /** The host refused an image an agent showed in its message by path. */
  local_image_refused: {
    reason:
      | "changed"
      | "missing"
      | "not_absolute"
      | "not_image"
      | "not_shown"
      | "outside_roots"
      | "too_large";
    via: "ipc" | "remote";
  };
  /** Saving a chat to history threw; sent on the 1st, 10th, 100th… failure in a row. */
  chat_history_save_failed: {
    reason: "no_space" | "other" | "permission" | "string_length";
    /** Failures in a row for this chat, this one included. */
    consecutive_bucket: "1" | "10" | "100" | "1000+";
    message_count_bucket: "1-100" | "101-500" | "501-2000" | "2000+";
  };
  /** Boot took back the agents the agent daemon kept running. */
  agents_reattached: {
    reattached_bucket: "0" | "1" | "2-5" | "6+";
    /** Exited while no host was up, or stopped because they couldn't come back. */
    dead_bucket: "0" | "1" | "2-5" | "6+";
  };
  /** The host went down with agents running, and what became of them. */
  agents_quit_choice: {
    choice: "keep" | "stop";
    /** `dialog`: the quit prompt; `setting`: the app setting, no prompt; `update`: an update restart. */
    source: "dialog" | "setting" | "update";
    running_bucket: "0" | "1" | "2-5" | "6+";
  };
  agents_auto_resumed: {
    pinned_count: number;
    resumed_count: number;
    /** Unpinned because their session or worktree was gone. */
    missing_count: number;
    failed_count: number;
  };
  /** A chat was forked from one of its messages into a new agent. */
  agent_chat_forked: {
    /** `native`: the runner forked its own transcript; `seeded`: the history went in as text. */
    history: "native" | "seeded";
    into: "agent" | "session";
    runner: TelemetryRunner;
  };
  agent_restored: {
    /** `native`: the runner forked its own transcript; `seeded`: the history went in as text. */
    history: "native" | "seeded";
    is_fresh_start: boolean;
    keep_turn_number: number;
    runner: TelemetryRunner;
  };
  commit_message_drafted: {
    style: "conventions" | "custom";
    /** Staged changes only, or everything uncommitted (the phone). */
    scope: "all" | "staged";
    /** The session had a live chat to draw on. */
    has_chat: boolean;
    duration_bucket: "<10s" | "10-30s" | "30-90s" | "90s+";
    success: boolean;
  };
  agent_side_question: {
    /** The agent was mid-turn when asked. */
    agent_busy: boolean;
    duration_bucket: "<10s" | "10-30s" | "30-90s" | "90s+";
    runner: TelemetryRunner;
    success: boolean;
  };
  /** A device or this computer turned an alert category on or off. */
  notification_category_changed: {
    category: "finished" | "needs_you" | "teammate";
    on: boolean;
    /** This computer's own banners, or a paired device's alerts. */
    surface: "desktop" | "device";
  };
  agent_started: {
    has_model: boolean;
    has_parent: boolean;
    has_resume_id: boolean;
    permission_mode: string;
    session_kind: SessionKind;
    /** Took the session's warm spare instead of spawning. */
    warm: boolean;
    /** Its prompt, and its subagents', carry the conductor guide. */
    conductor_guide: boolean;
    /** Its prompt carries the Linear / Figma tools section (an integration is connected). */
    integrations_guide: boolean;
    /** Devices its spawner handed it (`spawn_agent` `devices`); 0 for a warm spare. */
    attached_device_count: number;
    /** Related projects (and their run commands) its prompt lists. */
    related_project_count: number;
    /** Its spawner turned device control off for it (`tools.disabled`). */
    device_control_off: boolean;
    /** The harness it runs on; a user's own runner is just `custom`. */
    runner: TelemetryRunner;
    /** It runs as its project's default Claude account (no session pin). */
    on_project_account: boolean;
    /** "Stream agent replies" was on when it started. */
    streams_replies: boolean;
  };
  /** A spawn was refused because the runner's CLI isn't installed. */
  runner_unavailable: {
    runner: TelemetryRunner;
  };
  runner_account_action: {
    runner: TelemetryRunner;
    action: "check_again" | "install" | "sign_in" | "sign_out";
    outcome:
      | "failed"
      | "not_installed"
      | "opened_page"
      | "signed_in"
      | "signed_out"
      | "succeeded"
      | "unknown";
  };
  /** Never the agent's id: the registry is unbounded, so only how it runs. */
  runner_registry_acted: {
    action: "add" | "remove" | "update";
    success: boolean;
    distribution: "binary" | "npx" | "uvx";
  };
  runner_setup: {
    runner: TelemetryRunner;
    step: "install" | "login";
    outcome: "failed" | "opened_page" | "succeeded";
  };
  runner_update_available: {
    runner: TelemetryRunner;
    method: RunnerInstallMethod;
  };
  runner_update_dismissed: { runner: TelemetryRunner };
  runner_updated: {
    runner: TelemetryRunner;
    method: RunnerInstallMethod;
    success: boolean;
    trigger: "auto" | "manual";
    duration_bucket: "<10s" | "10-30s" | "30-90s" | "90s+";
  };
  spare_discarded: {
    reason:
      | "account"
      | "config"
      | "evicted"
      | "exited"
      | "idle"
      | "runner"
      | "session";
  };
  spare_failed: undefined;
  agent_account_switched: {
    had_history: boolean;
    queued: boolean;
    after_limit: boolean;
    source:
      | "auto_limit"
      | "limit_card_child"
      | "limit_card"
      | "picker"
      | "signed_out_card";
    success: boolean;
  };
  agent_transferred: {
    runner: TelemetryRunner;
    target: "existing_session" | "new_session";
    /** The chat moved to a session of another project. */
    cross_project: boolean;
    /** `native`: the runner forked its own transcript; `seeded`: the history went in as text. Absent on failure. */
    history?: "native" | "seeded";
    success: boolean;
  };
  agent_continued_on_runner: {
    from_runner: TelemetryRunner;
    to_runner: TelemetryRunner;
    after_limit: boolean;
    source: "limit_card" | "menu" | "signed_out_card";
    /** `mcp`: a lean seed plus the transcript tool; `inline`: a larger seed only. */
    seed: "inline" | "mcp";
    native: boolean;
    success: boolean;
  };
  /** A chat moved to another runner in place, from the composer's picker. */
  agent_runner_switched: {
    from_runner: TelemetryRunner;
    to_runner: TelemetryRunner;
    /** It waited for a reply in progress to finish. */
    deferred: boolean;
    /** The chat had history, so the new runner got it as a seed. */
    seeded: boolean;
    success: boolean;
  };
  /** A message went out replying to an earlier one in the chat. */
  agent_message_quoted: {
    quoted_role: "assistant" | "system" | "user";
  };
  /** Notifications for a session or a whole project were muted or unmuted. */
  notifications_muted: {
    scope: "project" | "session";
    muted: boolean;
  };
  agent_limit_auto_continue: {
    action: "cancelled" | "dismissed" | "gave_up" | "scheduled" | "sent";
    has_reset_time: boolean;
  };
  agent_limit_auto_switch: { outcome: "failed" | "no_account" | "switched" };
  agent_nudged: { critical: boolean; tagged: boolean };
  /** A stopped agent restarted in place from its tab. */
  agent_resumed_inline: {
    stop_reason:
      | "auth"
      | "crashed"
      | "disk_full"
      | "exited"
      | "killed"
      | "unknown"
      | "usage_limit";
    via: "button" | "send";
  };
  agent_stopped: undefined;
  agent_transcript_read: {
    has_subagents: boolean;
    target: "agent" | "subagent";
  };
  app_error: { message: string; scope: string };
  app_launched: undefined;
  app_quit: undefined;
  automation_extra_instructions_changed: { has_instructions: boolean };
  automation_once_fired: {
    outcome: "caught_up" | "missed" | "overlap" | "ran";
  };
  automation_trigger_changed: {
    trigger_kind:
      | "manual"
      | "once"
      | "schedule"
      | "signal"
      | "slack"
      | "webhook";
    /** `set`: a new kind was saved. `secret_rotated`: a webhook secret was made. */
    action: "secret_rotated" | "set";
  };
  automation_event_fired: {
    trigger_kind: "other" | "signal" | "slack" | "webhook";
    event_kind:
      | "assigned"
      | "ci_failed"
      | "followed"
      | "mentioned"
      | "mixed"
      | "new_issue"
      | "new_pr"
      | "other"
      | "review_requested"
      | "slack_message"
      | "webhook";
    outcome: "dropped" | "ran" | "rate_capped";
  };
  /** Following in a signal trigger changed. */
  signal_follow_changed: {
    action: "add" | "ended" | "extend" | "remove";
    kind:
      | "linear_issue"
      | "linear_project"
      | "pull_request"
      | "slack_channel"
      | "slack_thread";
    by: "teammate" | "user";
    derived_count: number;
    reachable: boolean;
  };
  /** A run fired by Following tried something that would leave Argus and was refused. */
  followed_run_refused: { tool: "ask_teammate" | "mcp" | "shell" };
  /** A teammate changed its own follows, duties or soul, or was asked to by someone else. */
  signal_follow_caught_up: {
    by: "assistant" | "teammate" | "user";
    surface: "follow_line" | "following_menu" | "tool";
    item_count: number;
    event_count: "0" | "1-10" | "11-50" | "51+";
    outcome: "skipped" | "started";
  };
  teammate_self_change: {
    action:
      | "add_duty"
      | "catch_up"
      | "follow"
      | "soul"
      | "unfollow"
      | "update_duty";
    outcome: "accepted" | "applied" | "asked_owner" | "declined" | "refused";
  };
  automation_conversation_continued: { outcome: "continued" | "fell_back" };
  /** A run needs a connector (its follows, its playbook) that isn't connected for its account. */
  automation_connector_missing: {
    connector:
      | "figma"
      | "jira"
      | "linear"
      | "notion"
      | "other"
      | "sentry"
      | "slack";
    state: "failed" | "needs_auth" | "not_set_up" | "other";
  };
  automation_precheck_ran: { outcome: "failed" | "passed" | "timed_out" };
  automation_run_started: {
    /** `none` unpinned; otherwise whether the pinned account could run it. */
    account_pin: "missing" | "none" | "ok" | "reauth";
  };
  automation_github_read: {
    success: boolean;
    tool: "artifact_search" | "get";
  };
  blueprint_drafted: {
    project_count_bucket: "1" | "2-3" | "4+";
    /** Set when a blueprint is saved from a draft, not when the draft is made. */
    saved: boolean;
    success: boolean;
  };
  blueprint_edited: { action: "create" | "delete" | "update" };
  blueprint_revised: { success: boolean };
  blueprint_project_created: {
    failed_step?: "create_repo" | "register" | "start_agent" | "validate";
    github: boolean;
    reference_count_bucket: "0" | "1" | "2-3" | "4+";
    scaffold: "empty" | "github_template";
    success: boolean;
    visibility: "private" | "public";
  };
  browser_devtools_requested: { available: boolean };
  browser_element_source_resolved: {
    method: "attribute" | "none" | "react" | "sourcemap" | "svelte" | "vue";
  };
  claude_account_rechecked: {
    badge_cleared: boolean;
    outcome: "ok" | "rate_limited" | "reauth" | "unknown";
  };
  cli_chats_imported: {
    imported_bucket: "0" | "1-5" | "6-20" | "21-100" | "100+";
    project_count: number;
    skipped_bucket: "0" | "1-5" | "6-20" | "21-100" | "100+";
    trigger: "boot" | "interval" | "manual" | "project_added";
  };
  cli_projects_imported: { count: number; source: "dialog" | "onboarding" };
  cli_projects_scanned: {
    source: "dialog" | "onboarding";
    candidate_bucket: "0" | "1-5" | "6-20" | "21-100" | "100+";
    truncated: boolean;
  };
  color_theme_changed: {
    theme: "amber" | "ember" | "grove" | "iris" | "muted" | "ocean" | "rose";
  };
  conductor_config_imported: {
    format: "conductor_json" | "settings_toml";
    has_archive: boolean;
    has_setup: boolean;
    note_count: number;
    run_count: number;
  };
  conductor_current_updated: {
    pin_dropped: boolean;
    pruned_count: number;
    source: "bundled" | "pinned";
    success: boolean;
  };
  design_compared: {
    diff_bucket: "<2%" | "<10%" | "<30%" | ">=30%";
    matched: boolean;
    mode: "component" | "screen";
    source: "agent" | "app";
  };
  /** A file in a diff was ticked or unticked as viewed. */
  diff_file_viewed: { source: "pull_request" | "session"; viewed: boolean };
  /** The files were put back to the end of an earlier turn from the timeline. */
  session_turn_restored: { turns_back: number };
  session_turn_restore_undone: undefined;
  /** A session's whole branch stack, or one layer of it, was diffed. */
  session_stack_diff_viewed: {
    layer_count_bucket: "2" | "3-4" | "5+";
    scope: "layer" | "stack";
  };
  /** A worktree adopted from disk was a layer of another session's stack, so it was listed under that session. */
  session_stack_worktree_linked: undefined;
  /** An agent asked for a session Argus refused to make. */
  session_create_refused: { reason: "stack_layer" };
  /** A Device Tools action ran on a local simulator or Android device, from any client. */
  device_tool_used: {
    action:
      | "appearance"
      | "bold_text"
      | "button_shapes"
      | "clear_location"
      | "color_filter"
      | "increase_contrast"
      | "invert_colors"
      | "layout_bounds"
      | "location"
      | "mobile_data"
      | "open_url"
      | "permission"
      | "push"
      | "reduce_motion"
      | "reduce_transparency"
      | "relaunch_app"
      | "rotate"
      | "screen_reader"
      | "screenshot"
      | "terminate_app"
      | "text_size"
      | "wifi";
    platform: "android" | "ios";
    success: boolean;
  };
  device_host_added: { has_identity_file: boolean; has_port: boolean };
  device_host_removed: undefined;
  device_name_changed: {
    source: "account_list" | "server_tray" | "settings" | "terminal";
    linked: boolean;
  };
  /** Text typed into a device went in by paste, came from a clipboard, or failed. */
  device_text_sent: {
    platform: "android" | "ios";
    method: "conductor" | "keys" | "paste" | "unknown";
    via: "clipboard" | "typing";
    success: boolean;
  };
  device_host_tested: {
    failure:
      | "auth"
      | "host_key"
      | "invalid_config"
      | "no_xcode"
      | "none"
      | "not_macos"
      | "timeout"
      | "unknown"
      | "unreachable"
      | "unsupported_arch";
    success: boolean;
    ios: boolean;
    android: boolean;
  };
  eas_account_checked: {
    credential_source: "eas-login" | "env" | "none" | "settings";
    failure: EasFailure | "none";
    success: boolean;
  };
  eas_device_host_added: { has_app_id: boolean; has_token: boolean };
  eas_device_host_removed: {
    left_outstanding: boolean;
    running_sessions: number;
  };
  eas_session_ended: {
    duration_bucket: "<10m" | "<30m" | "<60m" | ">=60m" | "unknown";
    reason: "closed" | "expired" | "host_removed" | "leftover" | "shutdown";
  };
  eas_session_start_failed: { reason: EasFailure };
  eas_session_started: { wait_bucket: "<1m" | "<3m" | "<10m" | ">=10m" };
  follow_ups_suggested: { count: number; success: boolean };
  /** An armed child stopped: its parent got a callback note, or why it didn't. */
  parent_callback: {
    action:
      | "merged"
      | "sent"
      | "skipped_parent_gone"
      | "skipped_read"
      | "skipped_waiting";
    reason: "error" | "idle" | "needs_answer" | "stopped";
  };
  chat_references_linked: {
    surface: "assistant" | "automation" | "coding" | "teammate";
    by_agent: number;
    by_host: number;
    kinds: (
      | "agent"
      | "ciRun"
      | "commit"
      | "issue"
      | "pullRequest"
      | "session"
    )[];
  };
  artifact_tool_used: {
    action: "open" | "other" | "publish" | "read";
    success: boolean;
  };
  host_heap_sampled: {
    agents: number;
    heap_limit_bucket: "<25%" | "<50%" | "<75%" | ">=75%";
    heap_used_bucket: "<1GB" | "<2GB" | "<4GB" | "<256MB" | ">=4GB";
    mcp_sessions: number;
    uptime_bucket: "<1d" | "<3d" | "<6h" | ">=3d";
  };
  integration_connected: {
    method: "key" | "oauth";
    service: "figma" | "linear";
    success: boolean;
  };
  integration_reauth_needed: { service: "figma" | "linear" };
  /** `template_id`: a built-in gallery id, or `none`. */
  teammate_created: {
    source: "blank" | "described" | "promoted" | "template";
    template_id: string;
  };
  teammate_deleted: {
    kept_duties: boolean;
    duty_count_bucket: "0" | "1" | "2-5" | "6+";
  };
  teammate_soul_changed: { via: "edit" | "revise" };
  /** Turned on or paused; its duties follow. */
  teammate_enabled_changed: {
    enabled: boolean;
    duty_count_bucket: "0" | "1" | "2-5" | "6+";
  };
  /** An automation or teammate used `review_pull_request` / `merge_pull_request`. */
  automation_pull_request_acted: {
    tool: "merge" | "review";
    outcome: "done" | "failed" | "refused";
  };
  /** An automation's session ran `git push`; checked for target and guardrails. */
  automation_shell_push_checked: {
    outcome: "allowed" | "refused";
    to_existing_branch: boolean;
    reason:
      | "base_unknown"
      | "existing_branch"
      | "force"
      | "guardrails"
      | "no_branch"
      | "wide"
      | null;
  };
  /** `overrides`: projects with a level of their own after the change. */
  teammate_project_autonomy_changed: { overrides: number };
  /** `resumed`: an earlier conversation was picked back up from disk. */
  /** `left_plan_mode`: the conversation was in plan mode for its Propose ceiling. */
  teammate_owner_turn: { left_plan_mode: boolean };
  teammate_thread_opened: {
    new_thread: boolean;
    resumed: boolean;
    kind: "fresh" | "main" | "thread";
  };
  /** The assistant's chat was opened, from Home, its panel or the shortcut. */
  assistant_opened: {
    surface: "home" | "panel" | "shortcut";
    platform: "android" | "ios" | "linux" | "mac" | "web" | "windows";
  };
  /** The assistant changed a setting, an automation or a teammate. */
  assistant_setting_changed: {
    kind: "automation" | "blueprint" | "setting" | "teammate" | "widget";
    action:
      | "add_job"
      | "approve"
      | "create"
      | "delete"
      | "disable"
      | "enable"
      | "follow"
      | "move"
      | "remove_job"
      | "run"
      | "unfollow"
      | "update";
    /** `none` for anything but a setting. */
    scope: "app" | "mac" | "none" | "project" | "user_project";
    key_count: number;
  };
  /** A change card's Undo put it back. */
  assistant_setting_undone: {
    kind: "automation" | "blueprint" | "setting" | "teammate" | "widget";
    action:
      | "add_job"
      | "approve"
      | "create"
      | "delete"
      | "disable"
      | "enable"
      | "follow"
      | "move"
      | "remove_job"
      | "run"
      | "unfollow"
      | "update";
    scope: "app" | "mac" | "none" | "project" | "user_project";
  };
  /** A widget's data source failed to refresh; its last values stay. */
  widget_refresh_failed: {
    source_kind: "argus" | "command" | "mcp" | "none";
    reason: "exit" | "not_json" | "timeout" | "unavailable";
    trigger: "manual" | "save" | "schedule";
  };
  /** Refresh now, from a Widgets screen or the Assistant. */
  widget_refreshed_now: {
    source_kind: "argus" | "command" | "mcp" | "none";
    success: boolean;
  };
  /** The user approved a widget's shell command in the chat; `scheduled`: it refreshes on its own. */
  widget_command_approved: { scheduled: boolean };
  /** A widget was deleted from a Widgets screen. */
  widget_deleted: { source_kind: "argus" | "command" | "mcp" | "none" };
  /** A building chat opened from the Widgets screen or the intro. */
  widget_compose_opened: {
    intent: "edit" | "fix" | "new" | "template";
    platform: "android" | "ios" | "linux" | "mac" | "web" | "windows";
  };
  /** A project agent changed its own project's settings. */
  agent_project_settings_changed: { key_count: number };
  /** Undo on a project agent's settings change put it back. */
  agent_project_settings_undone: { key_count: number };
  /** The assistant took the user to a screen. */
  assistant_navigated: { route_pattern: string; targeted: boolean };
  /** The Upcoming screen read the next runs; `waiting`: one is held up. */
  upcoming_viewed: {
    count_bucket: "0" | "1-5" | "6-20" | "21+";
    waiting: boolean;
  };
  /** A conversation's turn stopped short, and why. */
  teammate_thread_failed: {
    kind: "auth" | "crashed" | "error" | "interrupted" | "limit";
  };
  /** A teammate's Slack reply was edited or deleted from Argus; `success`: Slack took it. */
  teammate_slack_post_changed: {
    action: "delete" | "edit";
    success: boolean;
  };
  /** `kind`: the failure it was resumed from, null when there was none. */
  teammate_thread_resumed: {
    source: "app" | "auto" | "slack";
    kind: "auth" | "crashed" | "error" | "interrupted" | "limit" | null;
  };
  /** A teammate's reply went out as a banner or push; `duty`: it reported on a duty run. */
  teammate_message_notified: { duty: boolean; failed: boolean };
  /** A teammate message banner on this computer was clicked. */
  teammate_message_opened: undefined;
  /** `delivered`: the teammate's conversation was handed the run. */
  teammate_duty_reported: {
    status: "failed" | "succeeded";
    delivered: boolean;
  };
  /** `answered`: a reply was posted back. */
  /** `depth`: teammates already in the chain when this one was asked. */
  teammate_handoff: {
    depth: number;
    /** A teammate, one of the person's session agents, or the Assistant. */
    asker: "assistant" | "session" | "teammate";
    outcome: "delivered" | "refused_depth" | "refused_loop";
  };
  teammate_mention_answered: { surface: "linear"; answered: boolean };
  /** A chat message named a teammate's `@handle`, or one shaped like a handle that close to a teammate's. */
  teammate_mentioned: {
    surface: "assistant" | "front_desk" | "session" | "teammate";
    resolved: boolean;
  };
  /** `workspaces`: how many this computer knows after the attempt. */
  slack_connected: { success: boolean; workspaces: number };
  slack_app_created: { success: boolean };
  /** `rejected`: Slack stopped accepting the saved app-level token. */
  slack_disconnected: { reason: "rejected" | "user" };
  slack_message_handled: {
    kind: "dm" | "mention" | "thread_reply";
    outcome:
      | "asked_project"
      | "claimed"
      | "continued"
      | "refused"
      | "started"
      | "teammate";
    has_images: boolean;
    thread_context: boolean;
  };
  /** A teammate's proposal card in a Slack thread. */
  slack_proposal_card: {
    action:
      | "dismissed"
      | "project_changed"
      | "shown"
      | "start_failed"
      | "started";
  };
  /** A teammate was told how a session started from its card ended. */
  slack_session_reported: { success: boolean };
  /** A message opened with an `@handle` no teammate has. */
  slack_unknown_handle: { suggested: boolean; answered: boolean };
  /** Delete session on a finished session's status message. */
  slack_session_deleted: { success: boolean; had_work: boolean };
  /** A workspace's app can't react, so turn status went back to a message. Once per connection. */
  slack_thread_membership: { action: "left" | "rejoined" };
  /** `outcome`: how the front desk passed a follow request on, or `picked` when its asker chose a teammate. */
  slack_follow_routed: {
    outcome: "named" | "no_teammate" | "picked" | "picker" | "related";
    from_owner: boolean;
  };
  slack_status_fallback: {
    reason: "missing_scope" | "thread_status_refused";
  };
  slack_untagged_route_set: {
    route: "session" | "teammate";
    teammate: "front_desk" | "none" | "picked";
  };
  slack_permission_answered: { decision: "allow" | "deny" };
  /** `count`: automations one channel message fired. */
  slack_automation_fired: { count: number };
  slack_report_posted: { success: boolean };
  issue_designs_resolved: { frames: number; named: number };
  /** An agent's `figma_get_frame`; `outcome` mirrors `FigmaOutcome` in `integrations/figma/resolve.ts`. */
  figma_frame_fetched: {
    outcome:
      | "api_error"
      | "bad_url"
      | "frame"
      | "no_access"
      | "not_found"
      | "other"
      | "page"
      | "rate_limited"
      | "section"
      | "unsupported_type";
  };
  issue_filed_from_device: { has_screenshot: boolean };
  issue_report_posted: { has_screenshots: boolean; trigger: "merge" | "pr" };
  linear_issue_updated: { field: "comment" | "priority" | "status" };
  /** Mirrors `LegacyTunnelKind` in `services/remote/legacyTunnels.ts`. */
  legacy_tunnel_retired: {
    kind: "cloudflare_quick" | "cloudflare_token" | "tailscale_funnel";
    reason: "managed" | "user";
  };
  /** A phone's Live Activity stopped getting updates from this computer. */
  live_activity_ended: {
    failed_sends: number;
    reason: "settled" | "token_dead" | "unregistered";
    updates: number;
  };
  limit_handoff_offered: { eligible_count_bucket: "1" | "2" | "3+" };
  agent_signed_out_offered: { has_other_accounts: boolean };
  agent_signed_in_continued: { success: boolean };
  lsp_feature_used: {
    feature:
      | "code_action"
      | "definition"
      | "document_symbols"
      | "format"
      | "hover"
      | "references"
      | "rename"
      | "signature_help"
      | "workspace_symbols";
    language: LspLanguage;
    success: boolean;
  };
  lsp_server_crashed: { gave_up: boolean; language: LspLanguage };
  lsp_server_started: {
    duration_bucket: "<1s" | "<5s" | "<30s" | ">=30s";
    language: LspLanguage;
    /** Swift only. */
    project?: "files" | "swiftpm" | "xcode";
    source: "bundled" | "none" | "path" | "toolchain";
    success: boolean;
  };
  lsp_setup_needed: {
    language: LspLanguage;
    reason: "loose_files" | "no_build_server" | "not_built";
  };
  managed_tunnel_failed: {
    stage: "connect" | "credentials" | "install" | "unavailable";
  };
  managed_tunnel_started: {
    created: boolean;
    install: "downloaded" | "managed" | "override" | "path";
  };
  /** A tool's MCP Apps view was read from its server for the chat (cache hits send nothing). */
  mcp_app_loaded: {
    outcome: "failed" | "shown";
    transport: "http" | "stdio";
  };
  mcp_access_changed: {
    access: "admin" | "control" | "monitor";
    action: "approved" | "changed" | "denied" | "requested" | "revoked";
  };
  mcp_client_connected: {
    /** The CLI always has `admin`; an OAuth client has its grant. */
    access: "admin" | "control" | "monitor";
    via: "cli" | "oauth";
  };
  mcp_task_finished: {
    /** `task`: the client took a task handle and moved on; `blocking`: it waited in the call. */
    mode: "blocking" | "task";
    /** `cancelled`: the client cancelled the task or disconnected before it finished. */
    outcome: "cancelled" | "completed" | "failed";
    tool:
      | "complete_session"
      | "merge_session"
      | "wait_for_agent"
      | "wait_for_any_agent"
      | "wait_for_terminal";
  };
  onboarding_completed: undefined;
  project_config_local_migrated: { success: boolean };
  project_config_repo_migrated: { success: boolean; had_stored: boolean };
  project_default_account_changed: { action: "cleared" | "set" };
  default_branch_push_refused: undefined;
  project_config_transferred: {
    action: "export" | "import";
    outcome: "invalid_config" | "invalid_json" | "success";
  };
  project_icon_detected: {
    source:
      | "android"
      | "app_icon"
      | "desktop"
      | "expo"
      | "favicon"
      | "icon_composer"
      | "none"
      | "project_setting"
      | "root"
      | "web";
  };
  code_host_lookup: {
    host: "github" | "gitlab";
    success: boolean;
  };
  pull_request_drafted: {
    style: "conventions" | "custom";
    has_template: boolean;
    success: boolean;
  };
  pr_watch_ended: {
    reason: "closed" | "merged" | "session_deleted" | "stopped";
    wakes_bucket: "0" | "1" | "2-5" | "6+";
  };
  pr_watch_toggled: {
    action: "start" | "stop";
    via: "mcp" | "ui";
    success: boolean;
  };
  pr_watch_woke: {
    check_failed: boolean;
    checks_passed: boolean;
    comment: boolean;
    conflict: boolean;
    outcome: "no_agent" | "queued" | "sent";
  };
  /** Where a started proposal's work landed. */
  proposal_started: {
    landed: "existing_branch" | "existing_session" | "new_branch";
    auto_started: boolean;
  };
  proposal_start_failed: {
    stage: "creating_worktree" | "setting_up" | "starting_agent";
  };
  /** A GitHub Actions run was rerun, cancelled, dispatched or had an artifact saved, from any client. */
  ci_run_acted: {
    action:
      | "cancel"
      | "dispatch"
      | "download_artifact"
      | "rerun_failed"
      | "rerun";
    success: boolean;
  };
  /** A chat card first read a GitHub Actions run or a pull request's checks, once per card per launch. */
  ci_card_read: {
    kind: "pr_checks" | "run";
    source: "message" | "pull_request" | "tool_call";
    outcome: "failed" | "no_gh" | "not_found" | "rate_limited" | "read";
  };
  /** A `delete_paths` proposal's button was pressed and confirmed. */
  proposal_paths_deleted: {
    outcome: "deleted" | "failed" | "partial" | "refused";
    paths_bucket: "0" | "1" | "2-5" | "6+";
    freed_bucket: "<1gb" | "0" | "1-10gb" | "10-100gb" | "100gb+";
  };
  /** A lifecycle action from a pull request's screen, on any client: the host does the work. */
  pull_request_detail_acted: {
    action:
      | "delete_branch"
      | "edit_description"
      | "react"
      | "ready_for_review"
      | "reopen"
      | "resolve_in_session";
    host: "github" | "gitlab";
    success: boolean;
  };
  /** A pull request merged from any client; `bypass` when branch protection was skipped. */
  pull_request_merged: {
    host: "github" | "gitlab";
    strategy: "merge" | "rebase" | "squash";
    bypass: boolean;
    success: boolean;
  };
  pull_request_reviewed: {
    event: "approve" | "comment" | "request_changes";
    host: "github" | "gitlab";
    comments_bucket: "0" | "1-5" | "6-20" | "21+";
    success: boolean;
  };
  queued_message_sent_now: { mid_turn: boolean };
  /** A message sent while the agent was busy, and when it reached the agent. */
  busy_message_sent: { delivery: "after_turn" | "mid_turn" };
  /** A file attached on another device was saved into a session's worktree. */
  session_attachment_saved: {
    type_bucket: "archive" | "code" | "document" | "image" | "other" | "text";
    size_bucket: "<1MB" | "<5MB" | "<100KB" | ">=5MB";
  };
  /** A Word, PowerPoint, Excel or RTF file mentioned in a message had its text sent along. */
  attachment_text_extracted: {
    kind: "docx" | "pptx" | "rtf" | "xlsx";
    success: boolean;
  };
  remote_connection_opened: {
    trust: "account" | "paired";
    hosted_web: boolean;
  };
  remote_device_power: {
    action: "boot" | "shutdown";
    platform: "android" | "ios";
    success: boolean;
  };
  remote_device_watched: { platform: "android" | "ios"; success: boolean };
  remote_adb_proxy_started: { success: boolean };
  repository_clone_finished: {
    cancelled: boolean;
    duration_bucket: "<1m" | "<5m" | "<10s" | ">=5m";
    source: "android" | "ios" | "mac" | "web";
    success: boolean;
    url_kind: "https" | "shorthand" | "ssh";
  };
  repository_clone_started: {
    source: "android" | "ios" | "mac" | "web";
    url_kind: "https" | "shorthand" | "ssh";
  };
  review_guide_asked: { source: "pull_request" | "session"; success: boolean };
  review_guide_generated: {
    source: "pull_request" | "session";
    success: boolean;
    failure: "claude" | "empty" | "none" | "resolve" | "unreadable";
    files_bucket: "0" | "1-5" | "6-20" | "21-100" | "100+";
    stops_bucket: "0" | "1-5" | "6-20" | "21-100" | "100+";
    duration_bucket: "<1m" | "<3m" | "<10m" | ">=10m";
  };
  secret_store_migrated: {
    outcome: "failed" | "migrated";
    store: "mcp_tokens" | "remote_devices";
  };
  scratch_pad_created: { has_name: boolean };
  triage_started: { has_problem: boolean; success: boolean };
  session_created: {
    has_description: boolean;
    has_explicit_base_branch: boolean;
    has_explicit_branch: boolean;
    stacked: boolean;
    use_existing_branch: boolean;
  };
  session_adopted: {
    origin: "claude_code" | "conductor" | "other";
    setup_pending: boolean;
    trigger: SessionListTrigger;
  };
  worktree_cleanup_swept: {
    trigger: "manual" | "scheduled";
    removed_bucket: "0" | "1" | "2-5" | "6+";
    freed_bucket: "<1gb" | "0" | "1-10gb" | "10-100gb" | "100gb+";
    protected_bucket: "0" | "1" | "2-5" | "6+";
    failed: boolean;
  };
  worktree_slot_used: {
    /** reused/created: a session took a folder; pooled/removed/migrated: a session gave one back. */
    action: "created" | "migrated" | "pooled" | "removed" | "reused";
    has_keep_globs: boolean;
  };
  disk_usage_scanned: {
    reclaimable_bucket: "<1gb" | "0" | "1-10gb" | "10-100gb" | "100gb+";
    items_bucket: "0" | "1" | "2-5" | "6+";
  };
  disk_reclaimed: {
    trigger: "manual" | "scheduled";
    items_bucket: "0" | "1" | "2-5" | "6+";
    freed_bucket: "<1gb" | "0" | "1-10gb" | "10-100gb" | "100gb+";
    failed: boolean;
  };
  /** A pause was asked for; `reason` is the first refusal, or `none`. */
  session_paused: {
    trigger: "archive" | "auto" | "manual";
    outcome: "failed" | "paused" | "refused";
    reason: PauseRefusalReason | "none";
    cross_project: boolean;
  };
  session_resumed: {
    outcome: "branch_gone" | "failed" | "fetch_failed" | "resumed";
  };
  /** Simulators a session's agents made, deleted with its folder. */
  session_simulators_deleted: {
    trigger: "deleted" | "paused";
    count_bucket: "0" | "1" | "2-5" | "6+";
  };
  project_folder_action: {
    action:
      | "created"
      | "deleted"
      | "folder_moved"
      | "folder_reordered"
      | "project_moved"
      | "project_reordered"
      | "renamed";
    /** Only on `deleted`: how many projects moved up to its parent. */
    project_bucket?: "0" | "1" | "2-5" | "6+";
    /** Only on `deleted`: how many subfolders moved up to its parent. */
    folder_bucket?: "0" | "1" | "2-5" | "6+";
    /** Only on `created`: inside another folder. */
    nested?: boolean;
    /** Only on `project_moved`, `project_reordered` and `folder_moved`. */
    to?: "folder" | "top_level";
  };
  project_folder_appearance_changed: {
    changed: "both" | "color" | "icon";
    color: ProjectColor | "none";
    icon: ProjectFolderIcon | "none";
  };
  project_color_changed: {
    /** `automatic` went back to the colour the project's path picks. */
    color: ProjectColor | "automatic";
  };
  project_removed: {
    /** The desktop's IPC, or a gateway client (phone, Mac app, web). */
    via: "ipc" | "remote";
  };
  session_deleted: {
    delete_branch: boolean;
    kind: SessionKind;
    teardown_skipped: boolean;
  };
  session_merge_aborted: { kind: MergeAbortKind };
  session_stack_acted: {
    action: "land" | "restack";
    conflict: boolean;
    size: number;
    success: boolean;
  };
  session_merge_conflict: { conflicting_files: number; phase: MergePhase };
  /** An agent was started to rebase a session whose merge would conflict. */
  conflict_fix_started: { file_bucket: "1" | "2-5" | "6+"; success: boolean };
  session_merged: {
    /** `direct`: the one-step merge from a session's land card. */
    phase: MergePhase | "direct";
    strategy: MergeStrategy;
    /** The session is one repository of a cross-project session. */
    cross_project: boolean;
  };
  /** A session was made to span other repositories, or had more added. */
  cross_project_session_created: {
    /** Repositories it spans now, its own included. */
    repos_bucket: "2" | "3" | "4+";
    /** It already spanned others before this. */
    extended: boolean;
    /** At least one repository's worktree couldn't be made. */
    failed: boolean;
    /** A person in a client, or an agent through the Argus MCP tools. */
    source: "agent" | "user";
  };
  session_prompt_dispatched: { success: boolean };
  secret_requested: {
    delivery: "env" | "file";
    outcome: "cancelled" | "declined" | "feedback" | "provided";
  };
  compare_kept: {
    deleted: number;
    land: "merge" | "none" | "pull_request";
    success: boolean;
  };
  compare_started: {
    distinct_runners: number;
    from_issue: boolean;
    has_images: boolean;
    slots: number;
  };
  session_setup_recovered: {
    action: "mark_ready" | "retry";
    /** A worktree made outside Argus whose setup never ran, not a failed one. */
    pending: boolean;
    success: boolean;
  };
  session_teardown_ran: {
    command_count: number;
    success: boolean;
    duration_bucket: "<1m" | "<10m" | "<10s" | ">=10m";
  };
  session_started_from_issue: { source: "github" | "linear" };
  session_triaged: {
    action:
      | "archived"
      | "marked_read"
      | "marked_unread"
      | "snoozed"
      | "status_set"
      | "unarchived"
      | "unsnoozed"
      | "woke";
    /** Only on `snoozed`. */
    duration_bucket?: "<1d" | "<1w" | "<4h" | "1w+";
    /** Only on `status_set`; `cleared` goes back to following the pull request. */
    status?: "cleared" | "done" | "in_progress" | "in_review" | "todo";
    /** Only on `status_set`. */
    has_note?: boolean;
    /** Who did it; absent on `woke`. */
    actor?: "agent" | "user";
  };
  simulator_boot_failed: {
    reason:
      | "disk_full"
      | "missing_data"
      | "not_found"
      | "runtime_missing"
      | "timeout"
      | "unknown";
  };
  composer_draft_handoff: {
    from_client: ComposerDraftClientKind;
    to_client: ComposerDraftClientKind;
    via: "edit" | "send";
    has_text: boolean;
    has_images: boolean;
    has_elements: boolean;
  };
  star_prompt: {
    action: "dismissed" | "opened_repo" | "shown" | "starred";
    client: "android" | "ios" | "mac";
  };
  simulator_input_blocked: {
    action: "cleared" | "detected" | "restarted";
    still_blocked: boolean;
  };
  simulator_inspection_launched: {
    platform: "ios" | "tvos";
    outcome: "failed" | "ok" | "unavailable";
  };
  /** Argus set a simulator's hardware keyboard layout to the Mac's as it started driving it. */
  simulator_keyboard_layout_matched: {
    outcome: "applied" | "failed" | "unchanged" | "unknown_layout";
    layout: "other" | "unknown" | "us";
  };
  simulator_remote_stream_ended: {
    adaptive: boolean;
    downshifts_bucket: "0" | "1-2" | "3-10" | "10+";
    duration_bucket: "<1m" | "<10m" | "<10s" | ">=10m";
    lowest_level: "full" | "high" | "low" | "medium";
    platform: "android" | "ios";
  };
  simulator_repaired: { action: "delete" | "erase"; success: boolean };
  /** Wireless debugging: an Android phone was paired, connected or disconnected over Wi-Fi. */
  android_wireless: {
    action: "connect" | "disconnect" | "pair";
    success: boolean;
  };
  skill_installed: {
    /** True when it replaced a skill of the same name. */
    overwrote: boolean;
    runner: "claude-code" | "codex";
    scope: "project" | "user";
    source_kind: "archive" | "folder" | "gist" | "git";
    success: boolean;
  };
  skill_removed: {
    /** False for a skill that wasn't installed through Argus. */
    installed: boolean;
    runner: "claude-code" | "codex";
    scope: "project" | "user";
  };
  skill_shared: {
    /** A public gist or repository; false for a secret gist, a private repository or a file. */
    public: boolean;
    success: boolean;
    target: "file" | "gist" | "repo";
  };
  skill_updated: {
    /** False when the source had nothing new. */
    changed: boolean;
    source_kind: "archive" | "folder" | "gist" | "git";
    success: boolean;
  };
  skills_viewed: {
    count_bucket: "0" | "1-5" | "6-20" | "21+";
    /** How many were installed through Argus. */
    installed_count: number;
  };
  telemetry_disabled: undefined;
  terminal_stopped: {
    source: "mcp" | "rerun" | "ui";
    /** The signal that finished it; `SIGKILL` means it ignored the gentler ones. */
    step: "SIGINT" | "SIGKILL" | "SIGTERM";
    /** False when processes outlived SIGKILL. */
    stopped: boolean;
  };
  telemetry_enabled: undefined;
  usage_summary_loaded: {
    prices_available: boolean;
    range: "7d" | "24h" | "30d" | "90d";
    runner_count: number;
  };
  usage_prices_saved: {
    override_count: number;
    mapped_count: number;
  };
  runner_usage_limits_fetched: {
    runner: "antigravity" | "codex" | "cursor" | "grok" | "opencode";
    outcome: "failed" | "ok" | "unsupported";
    window_count: number;
  };
  /** A plan limit in use reached the warning threshold; once per window. */
  usage_warning_sent: {
    runner:
      | "antigravity"
      | "claude-code"
      | "codex"
      | "cursor"
      | "grok"
      | "opencode";
    threshold_bucket: "75" | "80" | "85" | "90" | "95" | "other";
    /** Another Claude account had room, so the warning offered Switch. */
    switch_offered: boolean;
  };
  /** Switch was pressed on a usage warning's banner on this computer. */
  usage_warning_switched: { success: boolean };
  usage_limits_fetched: {
    outcome: "failed" | "ok" | "unsupported";
    window_count: number;
  };
  worktrees_moved: {
    copied: boolean;
    duration_bucket: "<1m" | "<10m" | "<10s" | ">=10m";
    failed: number;
    moved: number;
    purpose: "automation" | "user";
  };
}

export type EventName = keyof EventMap;

/**
 * Variadic-tuple second arg: events whose props type is `undefined` are
 * called as `capture("name")`; all others require a typed props object.
 */
export type EventArgs<N extends EventName> = EventMap[N] extends undefined
  ? []
  : [props: EventMap[N]];
