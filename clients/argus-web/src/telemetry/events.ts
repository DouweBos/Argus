/**
 * Every event the web client sends, with its props — the browser's twin of
 * `packages/host/src/telemetryEvents.ts` and the iOS `TelemetryEvent`, with
 * the same guarantee: wrong props don't compile. Documented in
 * `docs/telemetry-events.md` (Web client), which `telemetryDocs.test.ts`
 * holds this file to.
 *
 * Only what the computer can't see: it already captures `agent_started`,
 * `session_created`, `session_merged` and the rest when this client asks.
 */

import type { ImageSizeBucket, ResultBucket } from "@argus/client-core";

/** Which bundle is running: served by the computer, or the hosted app. */
export type WebBuild = "hosted" | "network";

/** How long something lasted, never the exact duration. */
export type DurationBucket = "<10s" | "10s-1m" | "1m-10m" | "10m-1h" | "1h+";

/** Where a launch URL came from. */
/** `chat`: an `argus://` pill in a chat message. */
export type LinkSource = "chat" | "link" | "notification";

/** Where a file was opened from; `link` is a URL straight to it. */
export type FileViewSource = "changes" | "link" | "quick_open" | "search";

/** The palette (Cmd/Ctrl+P) or the session's Files screen. */
export type QuickOpenVia = "screen" | "shortcut";

/** Where the design viewer was opened from; `link` is a URL straight to it. */
export type DesignOpenSource = "issue" | "session";

export type TerminalKind = "run" | "setup" | "shell";
/** How an inbox proposal was answered. */
export type ProposalAction =
  | "accept"
  | "cleanup"
  | "copy_command"
  | "dismiss"
  | "request_revision"
  | "resolve";

/** A view the session context card switched to, its fold, or a row used. */
export type ContextCardAction =
  | "agent"
  | "branch"
  | "changes"
  | "code"
  | "collapse"
  | "design"
  | "expand"
  | "git"
  | "linked_issue"
  | "push"
  | "recent_chats";

/** What was done to a run. */
export type RunAction =
  | "cancel"
  | "delete"
  | "feedback"
  | "mark_read"
  | "save_scratch"
  | "schedule_scratch"
  | "start"
  | "start_scratch";

/** What was done to an automation's definition. */
export type AutomationAction =
  | "create"
  | "delete"
  | "describe"
  | "disable"
  | "duplicate"
  | "enable"
  | "regenerate"
  | "revise_playbook"
  | "save";

/** What was used on an automation's Overview. */
export type AutomationOverviewAction =
  | "first_run"
  | "sentence_link"
  | "show_all"
  | "status_action"
  | "strip_run";

/** The settings page a sentence link opened. */
export type AutomationOverviewPage =
  | "behaviour"
  | "memory"
  | "schedule"
  | "scope";

/** What was done to a teammate; creating, deleting and its soul are the computer's. */
export type TeammateAction =
  | "add_duty"
  | "archive_thread"
  | "disable"
  | "enable"
  | "remove_duty"
  | "save";

export type ClaudeAccountAction =
  | "add"
  | "reauth"
  | "remove"
  | "rename"
  | "select";
/** A move on a branch, a stash or the session's base branch. */
export type BranchActedAction =
  | "checkout"
  | "create"
  | "delete"
  | "merge"
  | "pin"
  | "pull"
  | "push"
  | "rebase"
  | "rename"
  | "set_base"
  | "stash_apply"
  | "stash_drop"
  | "stash_pop";

/** Where a teammate thread opened from its anchor started. */
export type TeammateThreadSurface = "direct" | "handoff" | "linear" | "slack";

export interface EventMap {
  web_launched: { build: WebBuild; paired: boolean };
  web_paired: { has_control: boolean };
  web_pair_failed: { reason: "invalid_code" | "failed" };
  web_link_opened: { screen: string; via: LinkSource; fallback: boolean };
  web_reference_card_opened: {
    kind:
      | "agent"
      | "ci_run"
      | "issue"
      | "proposal"
      | "pull_request"
      | "run"
      | "session";
  };
  web_connection_lost: { connected_bucket: DurationBucket };
  web_reconnected: { offline_bucket: DurationBucket };
  web_host_switched: { computer_count: number };
  web_integration_changed: {
    provider: "linear" | "figma";
    action: "connect" | "disconnect";
    success: boolean;
  };
  web_account_member_changed: {
    action: "remove" | "rename";
    role: "device" | "host";
    self: boolean;
    success: boolean;
    computers_reached: number;
  };
  web_account_left: {
    action: "delete" | "sign_out";
    outcome: "cancelled" | "done" | "failed";
    reverified: boolean;
  };
  web_file_viewed: { source: FileViewSource; language: string };
  web_quick_open_used: { via: QuickOpenVia; picked: boolean };
  web_file_search_run: {
    regex: boolean;
    result_bucket: ResultBucket;
    truncated: boolean;
  };
  web_terminal_viewed: { kind: TerminalKind; live: boolean };
  web_agent_start_submitted: {
    workspace: "current" | "existing" | "worktree";
    changed_workspace: boolean;
    has_images: boolean;
    effort_set: boolean;
  };
  web_message_action: {
    action: "copy" | "edit" | "fork_agent" | "fork_session";
    role: "assistant" | "user";
    success: boolean;
  };
  web_chat_history_used: { action: "delete" | "search" };
  web_transcript_work_log_opened: { working: boolean };
  web_composer_overflow_opened: undefined;
  web_image_edited: {
    outcome: "cancelled" | "done";
    rotated: boolean;
    cropped: boolean;
    mark_count: number;
    drawn: boolean;
    redacted: boolean;
  };
  /** Only what the computer can't see: its own `not_found`/`bad_request` it counts itself. */
  web_image_fetch_failed: {
    reason: "connection" | "decode" | "timeout";
    retry: boolean;
    size_bucket: ImageSizeBucket;
    /** A chat image, or a file an agent showed in its message. */
    source: "agent_message" | "chat";
  };
  web_mcp_servers_opened: undefined;
  web_proposal_handled: { action: ProposalAction };
  web_proposal_opened: undefined;
  web_run_acted: { action: RunAction };
  web_automation_edited: { action: AutomationAction };
  /** `page` only on `sentence_link`. */
  web_automation_overview_used: {
    action: AutomationOverviewAction;
    page?: AutomationOverviewPage;
  };
  web_memory_edited: { action: "delete" | "save" };
  web_teammate_edited: { action: TeammateAction };
  web_teammate_thread_opened: { surface: TeammateThreadSurface };
  web_teammates_now_opened: { part: "reports" | "upcoming" | "working" };
  web_app_error: { scope: string; message: string };
  web_host_feature_unsupported: { method: string };
  web_notifications_opened: { count: number };
  web_notifications_cleared: { scope: "all" | "one" };
  web_claude_account_changed: { action: ClaudeAccountAction };
  web_claude_sign_in_code_submitted: { success: boolean };
  web_default_changed: {
    setting: "autonomy" | "permission_mode";
    value: string;
  };
  web_appearance_changed: { appearance: "dark" | "light" | "system" };
  web_color_theme_changed: { theme: string };
  web_design_opened: { source: DesignOpenSource | "link" };
  web_eas_session_start_prompted: { outcome: "cancelled" | "confirmed" };
  web_browser_viewed: { streaming: boolean };
  web_issue_searched: { results_bucket: "0" | "1-5" | "6-20" | "21+" };
  web_issue_filter_changed: {
    action: "add" | "clear" | "flip" | "remove";
    field: string;
  };
  web_issue_start_submitted: {
    issue_count: number;
    changed_project: boolean;
    has_prompt: boolean;
  };
  web_work_landed: { action: "amend" | "commit" | "push"; success: boolean };
  web_commit_composed: {
    has_description: boolean;
    sign_off: boolean;
    signed: boolean;
  };
  web_branch_acted: { action: BranchActedAction };
  web_pull_request_acted: {
    action: "close" | "comment" | "fill" | "merge" | "open";
  };
  web_pull_request_tab_opened: {
    tab: "checks" | "commits" | "files" | "guide" | "overview";
  };
  web_pull_request_checks_used: {
    action: "fold" | "open_details" | "open_run" | "unfold";
    surface: "checks_tab" | "merge_box";
  };
  web_pull_request_overview_used: {
    action:
      | "copy_branch"
      | "copy_link"
      | "filter_all"
      | "filter_mine"
      | "filter_unresolved"
      | "open_cell"
      | "quote_reply"
      | "show_new";
  };
  web_context_card_used: { action: ContextCardAction };
  web_sidebar_filtered: undefined;
  web_sidebar_folder_toggled: { collapsed: boolean };
  web_side_panel_toggled: {
    open: boolean;
    tab: "assistant" | "changes" | "device" | "terminal";
  };
  telemetry_enabled: undefined;
  telemetry_disabled: undefined;
}

export type EventName = keyof EventMap;

export function durationBucket(ms: number): DurationBucket {
  if (ms < 10_000) {
    return "<10s";
  }
  if (ms < 60_000) {
    return "10s-1m";
  }
  if (ms < 600_000) {
    return "1m-10m";
  }

  return ms < 3_600_000 ? "10m-1h" : "1h+";
}
