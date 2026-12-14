/// Which setting changed, for `mac_settings_changed` — the field, never its value.
enum SettingsField: String {
  case theme
  case colorTheme = "color_theme"
  case displaySize = "display_size"
  case launchRoute = "launch_route"
  case notifyNeedsYou = "notify_needs_you"
  case notifyFinished = "notify_finished"
  case notifyTeammateMessages = "notify_teammate_messages"
  case usageWarningPercent = "usage_warning_percent"
  case starPrompt = "star_prompt"
  case runnerUpdateMode = "runner_update_mode"
  case worktreeLocation = "worktree_location"
  case automationWorktreeLocation = "automation_worktree_location"
  case cloneLocation = "clone_location"
  case worktreeCleanupEnabled = "worktree_cleanup_enabled"
  case worktreeCleanupLandedDays = "worktree_cleanup_landed_days"
  case worktreeCleanupIdleDays = "worktree_cleanup_idle_days"
  case worktreeCleanupMaxSize = "worktree_cleanup_max_size"
  case diskCleanupEnabled = "disk_cleanup_enabled"
  case autoPauseIdleDays = "auto_pause_idle_days"
  case worktreePoolMaxFree = "worktree_pool_max_free"
  case worktreePoolIdleDays = "worktree_pool_idle_days"
  case customEditors = "custom_editors"
  case telemetryMode = "telemetry_mode"
  case accountSelected = "account_selected"
  case accountAdded = "account_added"
  case accountRemoved = "account_removed"
  case accountRenamed = "account_renamed"
  case accountReauth = "account_reauth"
  case permissionMode = "permission_mode"
  case automationsEnabled = "automations_enabled"
  case teammatesEnabled = "teammates_enabled"
  case teammateRollover = "teammate_thread_rollover_turns"
  case assistantModel = "assistant_model"
  case newAgentWorkspace = "new_agent_workspace"
  case followUpSuggestions = "follow_up_suggestions"
  case claudeArtifacts = "claude_artifacts"
  case mcpApps = "mcp_apps"
  case streamAgentReplies = "stream_agent_replies"
  case warmAgents = "warm_agents"
  case agentIdleTimeoutMinutes = "agent_idle_timeout_minutes"
  case defaultAutonomy = "default_autonomy"
  case concurrency
  case dailyBudget = "daily_budget"
  case importCliChats = "import_cli_chats"
  case saveChatHistory = "save_chat_history"
  case quitWithAgentsRunning = "quit_with_agents_running"
  case allowedCommands = "allowed_commands"
  case allowedTools = "allowed_tools"
  case refusalAllowed = "refusal_allowed"
  case refusalDismissed = "refusal_dismissed"
  case runner
  case llmModel = "llm_model"
  case customRunnerSaved = "custom_runner_saved"
  case customAcpAgentSaved = "custom_acp_agent_saved"
  case customRunnerDeleted = "custom_runner_deleted"
  case mcpServers = "mcp_servers"
  case mcpTested = "mcp_tested"
  case mcpSignedIn = "mcp_signed_in"
  case mcpSignedOut = "mcp_signed_out"
  case toolToggled = "tool_toggled"
  case prereqFixed = "prereq_fixed"
  case conductorVersion = "conductor_version"
  case simulatorMatchKeyboardLayout = "simulator_match_keyboard_layout"
  case updateChannel = "update_channel"
  case editorFont = "editor_font"
  case editorFontSize = "editor_font_size"
  case editorTabWidth = "editor_tab_width"
  case editorInsertSpaces = "editor_insert_spaces"
  case editorWrapLines = "editor_wrap_lines"
  case editorShowInvisibles = "editor_show_invisibles"
  case editorInlineBlame = "editor_inline_blame"
  case editorFormatOnSave = "editor_format_on_save"
  case openFileLinksIn = "open_file_links_in"
  case markdownOpensIn = "markdown_opens_in"
  case languageServers = "language_servers"
  case linearMarkStarted = "linear_mark_started"
  case linearReport = "linear_report"
  case commitMessageStyle = "commit_message_style"
  case commitMessageInstructions = "commit_message_instructions"
  case usageLimitsInDetails = "usage_limits_in_details"
  case pinUsageInSidebar = "pin_usage_in_sidebar"
  case usageModelFilter = "usage_model_filter"

  var section: SettingsTab {
    switch self {
    case .theme, .colorTheme, .displaySize, .usageLimitsInDetails, .pinUsageInSidebar: .appearance
    case .launchRoute, .notifyNeedsYou, .notifyFinished, .notifyTeammateMessages, .usageWarningPercent, .starPrompt, .runnerUpdateMode, .customEditors, .telemetryMode,
      .cloneLocation:
      .general
    case .worktreeLocation, .automationWorktreeLocation, .worktreeCleanupEnabled, .worktreeCleanupLandedDays,
      .worktreeCleanupIdleDays, .worktreeCleanupMaxSize, .diskCleanupEnabled, .autoPauseIdleDays, .worktreePoolMaxFree,
      .worktreePoolIdleDays:
      .worktrees
    case .accountSelected, .accountAdded, .accountRemoved, .accountRenamed, .accountReauth:
      .accounts
    case .permissionMode, .newAgentWorkspace, .automationsEnabled, .teammatesEnabled, .teammateRollover, .followUpSuggestions, .claudeArtifacts, .streamAgentReplies,
      .warmAgents,
      .agentIdleTimeoutMinutes, .defaultAutonomy, .concurrency, .dailyBudget, .importCliChats, .saveChatHistory, .quitWithAgentsRunning, .allowedCommands, .allowedTools, .refusalAllowed,
      .refusalDismissed, .usageModelFilter:
      .agents
    case .runner, .llmModel, .assistantModel, .customRunnerSaved, .customAcpAgentSaved, .customRunnerDeleted: .llm
    case .mcpServers, .mcpApps, .mcpTested, .mcpSignedIn, .mcpSignedOut: .mcp
    case .toolToggled, .prereqFixed, .conductorVersion, .simulatorMatchKeyboardLayout: .tools
    case .updateChannel: .advanced
    case .linearMarkStarted, .linearReport: .integrations
    case .commitMessageStyle, .commitMessageInstructions: .git
    case .editorFont, .editorFontSize, .editorTabWidth, .editorInsertSpaces, .editorWrapLines,
      .editorShowInvisibles, .editorInlineBlame, .editorFormatOnSave, .openFileLinksIn, .markdownOpensIn, .languageServers:
      .editor
    }
  }
}
