import ArgusCore
import ArgusUI
import Foundation

/// Every event the Mac app sends itself — the Swift analogue of
/// `packages/host/src/telemetryEvents.ts`, so the wrong props don't compile.
///
/// The host already captures what it does on the app's behalf (`agent_started`,
/// `session_created`, …), so only what the host cannot see is here: the app's
/// own lifecycle, the supervisor, the host-lock handover, and navigation.
enum MacTelemetryEvent {
  enum Holder: String {
    case electron
    case mac
    case macServer = "mac_server"
    case cli
  }

  /// Whether the window runs its own host or is a second window on another app's.
  enum HostMode: String {
    case own
    case attached
  }

  /// What a row's right-click menu on `/agents` did.
  enum AgentsTableMenuAction: String {
    case rename
    case copyId = "copy_id"
    case close
  }

  enum LinkAction: String {
    case open
    case openInEditor = "open_in_editor"
    case openInArgus = "open_in_argus"
    case openInViewer = "open_in_viewer"
    case reveal
    case copyPath = "copy_path"
    case openUrl = "open_url"
    case copyLink = "copy_link"
    /// An `argus://` pill opened its screen.
    case openRoute = "open_route"
  }

  /// How much of the transcript a copy took.
  enum CopySpan: String {
    case selection
    case acrossMessages = "across_messages"
  }

  enum MessageAction: String {
    case copy
    case edit
    case forkSession = "fork_session"
    case forkAgent = "fork_agent"
  }

  enum MessageRole: String {
    case user
    case assistant
  }

  enum ImageViewerAction: String {
    case open
    case page
    case copy
    case save
    case openPreview = "open_preview"
    case openApp = "open_app"
    case reveal
    /// A video frame was grabbed, annotated and attached to the composer.
    case annotateFrame = "annotate_frame"
  }

  enum PortForwardAction: String {
    case start
    case open
    case stop
  }

  enum PortForwardVia: String {
    case runtimes
    case browser
  }

  enum TerminalAction: String {
    case newShell = "new_shell"
    case close
    case rename
    case run
    case stop
    /// A `single_runtime` project's other run was stopped to start this one.
    case stopOthersAndRun = "stop_others_and_run"
    case openLink = "open_link"
  }

  /// How the cost prompt before an EAS Simulator session was answered.
  enum EasPromptOutcome: String {
    case confirmed
    case cancelled
  }

  enum PowerAction: String {
    case boot
    case shutdown
    case disconnect
  }

  enum ElementPickSource: String {
    case browser
    /// The device inspector's Attach to Chat.
    case device
    /// Select Element on the live device preview.
    case devicePreview = "device_preview"
  }

  enum BrowserAction: String {
    /// Started from the panel's Open Browser button.
    case open
    case navigate
    case back
    case forward
    case reload
    case preset
  }

  enum InspectionAction: String {
    case capture
    case launch
    case select
    case edit
  }

  /// What a git action did, from any git view. GroveKit runs these in the app,
  /// so the host never sees them; host-run ones (merge into base, PRs) are
  /// captured there instead.
  enum HostsAction: String {
    case pair, attach, detach, forget, rename, focus
  }

  enum AccountMemberAction: String {
    case removed, renamed
  }

  enum GitViewSource: String {
    case tabs
    case more
  }

  enum DiffOption: String {
    case wrapLines = "wrap_lines"
    case imageMode = "image_mode"
  }

  enum GitAction: String {
    case stage
    case unstage
    case stageHunk = "stage_hunk"
    case unstageHunk = "unstage_hunk"
    case stageLines = "stage_lines"
    case unstageLines = "unstage_lines"
    case discard
    case discardHunk = "discard_hunk"
    case discardLines = "discard_lines"
    case commit
    case amend
    case checkout
    case branchCreate = "branch_create"
    case branchRename = "branch_rename"
    case branchDelete = "branch_delete"
    case merge
    case rebase
    case interactiveRebase = "interactive_rebase"
    case cherryPick = "cherry_pick"
    case revert
    case reset
    case reword
    case squash
    case drop
    case stashCreate = "stash_create"
    case stashApply = "stash_apply"
    case stashPop = "stash_pop"
    case stashDrop = "stash_drop"
    case snapshot
    case tagCreate = "tag_create"
    case tagDelete = "tag_delete"
    case fetch
    case pull
    case push
    /// Fetch, pull and push in one go, from the toolbar's Sync.
    case sync
    case resolveConflict = "resolve_conflict"
    case continueOperation = "continue_operation"
    case abortOperation = "abort_operation"
    case restoreFile = "restore_file"
    /// Ignore, stop tracking, rename, move to Trash or track with LFS from the changes list.
    case fileAction = "file_action"
    case undo
    case redo
    case bisect
    case submodule
    case remote
    case hook
    /// Repo config, auto-fetch or a per-project git preference changed.
    case config
    /// Pin or unpin a branch in the sidebar.
    case pin
    /// Archive or unarchive a branch in the sidebar.
    case archive
    case setUpstream = "set_upstream"
    /// A commit template or gitmoji went into the composer.
    case template
    case gitmoji
    /// The repository's commit identity switched to a saved profile.
    case identity
    case patchCreate = "patch_create"
    case patchApply = "patch_apply"
  }

  /// Which kind of session a sidebar rename named.
  enum RenamedSessionKind: String {
    case worktree
    case scratchPad = "scratch_pad"
  }

  /// How the sidebar list was narrowed.
  enum SidebarFilterKind: String {
    case search
    case project
  }

  /// How an issue's status or priority menu was opened.
  enum IssueMenuVia: String {
    case click
    case shortcut
  }

  /// What a session's context card was used for.
  enum ContextCardAction: String {
    case collapse
    case expand
    case recentChats = "recent_chats"
    case openEditor = "open_editor"
    case reveal
    case copyPath = "copy_path"
    case run
    case share
    case branch
    case switchBranch = "switch_branch"
    case pull
    case push
    case merge
    case deleteSession = "delete_session"
    case pullRequest = "pull_request"
    case changes
    case linkedIssue = "linked_issue"
    case design
    case mcp
    case setup
    case usageLimits = "usage_limits"
    case newStackedSession = "new_stacked_session"
    case restack
    case landStack = "land_stack"
    case switchStackLayer = "switch_stack_layer"
    case foldStack = "fold_stack"
    case unfoldStack = "unfold_stack"
  }

  case launched
  case quit(hadRunningAgents: Bool)
  case hostStarted(restarts: Int)
  case hostCrashed(exitCode: Int, attempt: Int)
  case hostFailed(crashes: Int)
  case hostLockConflict(holder: Holder)
  case hostHandover(holder: Holder, success: Bool)
  /// `holder` only when attached: whose host the window joined.
  case hostConnected(mode: HostMode, holder: Holder?)
  /// The host is too old for something the app asked; `method` is a protocol name.
  case hostFeatureUnsupported(method: String)
  /// `screen` is a route pattern, never an id.
  case screenViewed(screen: String)
  /// A saved chat was opened, resumed or deleted from a session's home.
  case chatHistoryUsed(action: ChatHistoryAction)
  /// A home card's button was used: notifications enabled, opened or dismissed,
  /// or a project removed from the recents grid.
  case homeCardActed(card: HomeCard, action: HomeCardAction)
  /// A scratch pad was created from the sidebar.
  case scratchPadCreated
  /// A start composer's workspace was switched; the worktree it creates is the host's `session_created`.
  case startWorkspacePicked(workspace: String)
  /// The current checkout's branch was switched from a start composer; the checkout itself is `mac_git_used`.
  case startBranchSwitched
  /// On connect this app handed the host preferences it had no value for yet.
  case prefsSupplied(keys: Int)
  /// A window tab was opened, closed or switched to.
  case tabUsed(action: TabAction)
  /// A session's Home, Agents, Code or Git panel was picked from the toolbar, the View menu or the palette.
  case sessionPanelSwitched(panel: String, via: PanelSwitchSource)
  /// ⌘W asked before closing an agent tab; `closed` is whether it went ahead.
  case agentCloseConfirmed(closed: Bool, running: Bool)
  /// One of the keyboard commands for agents, panels and screens was used.
  case menuCommandUsed(action: MenuCommandAction, via: MenuCommandSource)
  case gitCommandRefused(action: MenuCommandAction, reason: GitRefusalReason, via: MenuCommandSource)
  /// A key was changed in Settings → Keyboard; `command` is the catalog's fixed id, nil for Reset All.
  case shortcutChanged(action: ShortcutChangeAction, command: String?, conflict: Bool)
  /// An item in the menu-bar item's menu that does something.
  case menuBarUsed(action: MenuBarAction)
  /// The menu-bar item was shown or hidden, from Settings or by dragging it off the menu bar.
  case menuBarToggled(shown: Bool, via: MenuBarToggleSource, serverInstalled: Bool)
  /// Open at Login was switched; `status` is what macOS made of it.
  case loginItem(enabled: Bool, status: LoginItemStatus)
  /// Back or Forward through the window tab's history.
  case navigatedHistory(direction: HistoryDirection, via: HistorySource)
  /// A folder was browsed for on a paired host's disk.
  case hostFolderPicked(stage: FolderPickStage)
  /// A session's branch was renamed from its home.
  case branchRenamed(success: Bool)
  /// A project in the sidebar was folded shut or opened.
  case sidebarProjectToggled(collapsed: Bool)
  /// A project folder in the sidebar was folded shut or opened.
  case sidebarFolderToggled(collapsed: Bool)
  /// A sidebar project's root checkout, behind its upstream, was pulled from its menu.
  case sidebarProjectPulled(success: Bool)
  /// A project's (or the scratch pads') folded Done and Snoozed sessions were shown or hidden.
  case sidebarFoldToggled(expanded: Bool, done: Int, snoozed: Int)
  /// A session or scratch pad was renamed from the sidebar.
  case sessionRenamed(kind: RenamedSessionKind)
  /// The sidebar was searched (once per search) or narrowed to one project.
  case sidebarFiltered(kind: SidebarFilterKind)
  /// A session's context card was shown, hidden, or one of its actions used.
  /// `linkedRepo`: the row acted on a cross-project session's linked repository, not its primary.
  case contextCardUsed(action: ContextCardAction, linkedRepo: Bool = false)
  /// A sidebar session's hover card opened; `hasChanges` says its diff wasn't empty.
  case sessionHoverCardShown(hasChanges: Bool, hasPullRequest: Bool)
  /// The pull request link in a session's hover card was clicked.
  case sessionHoverCardPullRequestOpened
  /// A sidebar project's hover card opened.
  case projectHoverCardShown(hasSessions: Bool)
  /// The sidebar Usage button's session-limits card opened; `level` is the most severe session limit shown.
  case usageHoverCardShown(level: String)
  /// An issue page's status or priority menu opened; the change itself is the host's `linear_issue_updated`.
  case issuePropertyMenuOpened(property: LinearIssueProperty.Kind, via: IssueMenuVia)
  /// A workspace issue search settled; once per term, never the term itself.
  case issueSearched(results: String)
  /// An agent tab's context menu item was used; `action` names it.
  case agentTabMenuUsed(action: String)
  /// An agent tab was dragged to a new place in its session's tab bar.
  case agentTabReordered
  /// A column header on `/agents` sorted the table; `column` is the column's name, `ascending` its direction.
  case agentsTableSorted(column: AgentsTableSort.Column, ascending: Bool)
  /// A row's right-click menu on `/agents` was used; `count` is how many agents it acted on.
  case agentsTableMenuUsed(action: AgentsTableMenuAction, count: Int)
  /// The plan-limits strip on Home opened Usage; `level` is the most severe limit shown.
  case homeUsageOpened(level: String)
  /// The session-limits card pinned to the sidebar was pinned, unpinned or clicked to open Usage.
  case sidebarUsageUsed(action: SidebarUsageAction)
  /// A deep link or launch route was opened; `screen` is its route pattern.
  case linkOpened(screen: String, outcome: LinkOutcome)
  /// A transcript link was used; `relative` is whether the path needed the worktree.
  case transcriptLinkOpened(action: LinkAction, relative: Bool)
  /// Find in chat was closed after a search. Counts are bucketed, never the query.
  case transcriptFindUsed(matches: String, navigated: Bool)
  /// Transcript text was copied with ⌘C or the context menu.
  case transcriptCopied(span: CopySpan)
  /// A turn's folded work log was opened; `working` is whether the agent was still at it.
  case transcriptWorkLogOpened(working: Bool)
  /// The image viewer was opened, paged, or an image copied, saved or opened in Preview from it.
  case imageViewerUsed(action: ImageViewerAction)
  /// A transcript image failed on the Mac's side: timed out, connection lost or undecodable bytes.
  case imageFetchFailed(
    reason: ChatImageCache.FailureReason, source: ChatImageCache.FailureSource, retry: Bool, sizeBucket: String)
  /// A message's author badge opened the Slack message or Linear comment it came from.
  case messageSourceOpened(source: MessageSourceKind)
  /// A reference card under an agent's message was opened.
  case referenceCardOpened(kind: EntityReference.Kind)
  /// A teammate thread was opened from its anchor in the teammate's conversation.
  case teammateThreadOpened(surface: ArgusProtocol.TeammateThreadSurface)
  /// The first layer picked in a design viewer frame, on its render or in its layer list.
  case designLayerSelected(source: DesignViewerModel.SelectionSource)
  /// A message's hover action was used; edit and fork report whether the host took it.
  case messageAction(action: MessageAction, role: MessageRole, success: Bool)
  /// A chat-input feature the host can't tell from a plain send.
  case inputUsed(affordance: String)
  /// Something done to a terminal from the panel or the run control.
  case terminalUsed(action: TerminalAction)
  /// A terminal view attached and replayed the host's captured output.
  case terminalReplayed(bytes: String, truncated: Bool)
  /// Find in a terminal was closed after a search.
  case terminalFindUsed(matches: String, navigated: Bool)
  /// A runtime target was picked; `platform` is `ios`, `android`, `video`, `macos` or `web`.
  case runtimeTargetPicked(platform: String)
  /// A device picture was closed after being shown.
  case deviceWatched(platform: String, durationMs: Int, interacted: Bool)
  case devicePopoutOpened(platform: String)
  /// A capture card or camera picture was asked for: it started, or why not.
  case videoInputShown(outcome: VideoInputOutcome)
  /// A mirror of a Mac app's window was asked for; `missingPermission` is the first grant macOS still withholds.
  case macAppMirrorStarted(success: Bool, missingPermission: MacAppPermissions.Grant?)
  /// The macOS apps tool was turned on or off in Settings → Tools.
  case macAppsToggled(enabled: Bool)
  /// The side panel was shown or hidden for the session on screen.
  case panelToggled(shown: Bool, via: PanelSource)
  /// The side panel was docked to the right of the centre or under it.
  case panelDocked(position: PanelDock, via: PanelDockSource)
  /// A side panel tab was opened or brought to the front.
  case panelTabOpened(kind: PanelTabKind, via: PanelSource)
  /// An Artifact an agent published or opened was shown in the side panel.
  case artifactOpened(via: ArtifactSource)
  case devicePower(action: PowerAction, platform: String)
  /// The cost prompt before booting a stopped EAS Simulator device was answered.
  case easSessionStartPrompted(outcome: EasPromptOutcome)
  case browserUsed(action: BrowserAction)
  case inspectionUsed(action: InspectionAction, success: Bool)
  /// An element picked in the browser, the device inspector or the device preview and attached to the chat.
  case elementPicked(source: ElementPickSource, success: Bool)
  /// A message carrying picked elements was sent; `hasNote` when any of them had a note.
  case pickedElementsSent(hasNote: Bool)
  /// An image went out edited in the image editor: which kinds of edit, never where or what.
  case imageEdited(edits: ImageEdits, isFrame: Bool)
  /// A git action from the git panel; `scope` is `session` or `project`,
  /// `remote` when the session is on a paired host.
  case gitUsed(action: GitAction, scope: String, remote: Bool, success: Bool)
  /// A fix was picked from a git error banner; `kind` and `action` are the banner's enums.
  case gitRecoveryUsed(kind: String, action: String)
  /// A git dialog closed; `dialog` is GroveUIKit's kind, `submitted` whether it ran.
  case gitDialogClosed(dialog: String, submitted: Bool)
  /// The git sidebar's filter was typed into, once per filtering; `matched` is whether any branch matched.
  case gitSidebarFiltered(matched: Bool)
  /// A git view was picked from the panel's pill bar or its More menu; `view` is the route segment.
  case gitViewPicked(view: String, via: GitViewSource)
  /// Diffs switched between unified and split, from a diff's header or Settings.
  case diffLayoutChanged(layout: String, via: DiffViewSettings.Source)
  /// Another diff option changed: Wrap Lines, or how image diffs compare.
  case diffOptionChanged(option: DiffOption, value: String, via: DiffViewSettings.Source)
  /// Another host was paired, attached, detached, forgotten, renamed or shown.
  case hostsUsed(action: HostsAction, success: Bool)
  /// A pull request was opened, merged, commented on or closed through the host's `gh`.
  case pullRequestActed(action: PullRequestAction)
  /// A pull request's checks were unfolded or folded in the merge box, or a check was opened.
  case pullRequestChecksUsed(action: PullRequestChecks.UsedAction, surface: PullRequestChecks.Surface)
  /// This Mac asked to join the account, or approved or denied a device joining it.
  case accountJoinActed(action: AccountStore.JoinAction, role: AccountStore.JoinRole)
  /// Starting the account over from this Mac, or noticing it was started over elsewhere.
  case accountReset(action: ResetAction)
  /// Signing a request with this Mac's member key didn't simply work.
  case accountMemberAuth(outcome: AccountStore.MemberAuthOutcome)
  /// This Mac's own host, already linked when it went to add it: taken as is, or offered the move.
  case accountLocalHost(outcome: AccountStore.LocalHostOutcome)
  /// The main window's "removed from your account" notice: Join Again, or dismissed.
  case accountRemovedNotice(action: AccountStore.NoticeAction)
  /// A sign-in waiting on the browser was cancelled from the sign-in screen.
  case accountSignInCancelled(provider: AccountSignInProvider)
  /// This Mac removed or renamed a member of the account.
  case accountMemberChanged(action: AccountMemberAction, role: AccountMember.Role)
  /// This Mac's name setting changed; `linked`: renamed on the account too.
  case deviceNameChanged(source: AccountStore.NameSource, linked: Bool)
  /// A command palette entry was run; `section` is its group, never its title.
  case paletteCommandRun(section: String)
  /// The phone handed a session over; `matched` is whether it named this computer.
  case handoffContinued(matched: Bool)
  /// A first-run step was finished or skipped; `step` is the step's id.
  case onboardingStep(step: String, skipped: Bool)
  /// A one-click fixer ran; `prereq` is the check's id.
  case prereqFixed(prereq: String, success: Bool)
  case projectAdded(source: ProjectSource)
  case argusJsonGenerated(method: ArgusJsonMethod, outcome: ArgusJsonOutcome)
  /// Project Settings saved; `changed` buckets how many top-level keys moved.
  case projectSettingsSaved(changed: String, personal: Bool, success: Bool)
  /// A setting was changed in the Settings window; never its value.
  case settingsChanged(setting: SettingsField)
  /// A Remote Access setting was changed; `on` only for toggles.
  case remoteSettingChanged(setting: RemoteSetting, on: Bool?)
  /// The one-time "Turn on remote access?" confirmation was answered.
  case remoteAccessConsent(confirmed: Bool)
  /// A pairing moved on; `client` is the kind the device claimed, or `unknown`.
  case pairing(stage: PairingStage, client: String)
  case remoteDeviceManaged(action: RemoteDeviceAction, success: Bool)
  /// An attached host's live link moved to a better route (e.g. tunnel → Wi-Fi) without dropping.
  case routeUpgraded(from: RemoteEndpoint.Kind, to: RemoteEndpoint.Kind)
  /// A paired host's port was forwarded to this Mac, opened, or stopped.
  case portForwarded(action: PortForwardAction, via: PortForwardVia, success: Bool)
  /// Something done to a huddle from its sheet, chat or join requests.
  case huddleUsed(action: HuddleAction, hasDevice: Bool)
  case automationEdited(action: StoreEvent.AutomationAction)
  /// Something on an automation's Overview was used; `page` only for a sentence link.
  case automationOverviewUsed(action: AutomationOverviewAction, page: AutomationSection?)
  case runActed(action: StoreEvent.RunAction)
  case proposalHandled(action: StoreEvent.ProposalAction)
  /// The inbox was narrowed to one automation or project, or cleared.
  case inboxFiltered(by: InboxFilterField)
  /// A part of `/teammates`' Now strip opened what it counts.
  case teammatesNowOpened(part: TeammatesOverview.NowPart)
  case memoryEdited(action: StoreEvent.MemoryAction)
  /// A diff review comment was added or deleted, the review sent or discarded, or an agent asked to review.
  case diffReviewed(action: StoreEvent.DiffReviewAction, comments: Int)
  case diffScoped(scope: StoreEvent.DiffScopeKind)
  /// A session's timeline was opened; `turns` is how many it lists.
  case timelineOpened(turns: Int)
  /// A diff or the code view showed who wrote its lines; `files` is how many of the session's files carry marks.
  case lineAttributionShown(surface: LineAttributionSurface, files: Int)
  case reviewGuideUsed(action: StoreEvent.ReviewGuideAction, stops: Int)
  /// The code view read a file into a tab; `language` is a bundled grammar or `other`.
  case editorFileOpened(source: EditorOpenSource, language: String, sizeBucket: String, readOnly: Bool)
  case editorFileSaved(formatted: Bool, formatter: EditorFormatter, hadConflict: Bool)
  case editorConflictResolved(action: EditorConflictAction)
  /// A clean buffer took an agent's (or anyone's) change from disk; once per file per session.
  case editorExternalReload(agentRunning: Bool)
  case editorHighlightUnavailable(language: String, reason: String)
  case editorSearchRun(scope: EditorSearchScope, regex: Bool, resultBucket: String, truncated: Bool)
  case editorAskAgent(source: EditorAskSource, startedAgent: Bool)
  case editorCompletionAccepted(language: String)
  /// An editor command ran (comment, move line, add cursor, …); once per command per open file.
  case editorCommand(command: String)
  /// Quick open closed: what it was asked for, and whether something was opened.
  case editorQuickOpenUsed(mode: EditorQuickOpenMode, result: EditorQuickOpenResult)
  /// The caret line's blame was clicked to show its commit in History.
  case editorBlameCommitOpened(source: EditorBlameSource)
  /// A file or folder action from the code view's navigator; `success` false when the host refused it.
  /// A paste also says where it came from and how many things it put down (bucketed).
  case editorFileAction(
    action: EditorFileAction, target: EditorFileTarget, success: Bool, source: EditorPasteSource? = nil,
    count: String? = nil)
  /// A file showed rendered in the code view: Markdown's preview, a PDF, an image; once per tab.
  case previewOpened(kind: FilePreviewKind)
  /// A Mermaid diagram was drawn (or couldn't be), in a transcript or a preview; never a cached one.
  case mermaidRendered(failed: Bool)
  /// A code block's own copy button; `surface` is a chat or any other markdown.
  case codeCopied(surface: CodeCopySurface)

  var name: String {
    switch self {
    case .launched: "mac_launched"
    case .quit: "mac_quit"
    case .hostStarted: "mac_host_started"
    case .hostCrashed: "mac_host_crashed"
    case .hostFailed: "mac_host_failed"
    case .hostLockConflict: "mac_host_lock_conflict"
    case .hostHandover: "mac_host_handover"
    case .hostConnected: "mac_host_connected"
    case .hostFeatureUnsupported: "mac_host_feature_unsupported"
    case .screenViewed: "mac_screen_viewed"
    case .linkOpened: "mac_link_opened"
    case .chatHistoryUsed: "mac_chat_history_used"
    case .branchRenamed: "mac_branch_renamed"
    case .sidebarProjectToggled: "mac_sidebar_project_toggled"
    case .sidebarFolderToggled: "mac_sidebar_folder_toggled"
    case .sidebarProjectPulled: "mac_sidebar_project_pulled"
    case .sidebarFoldToggled: "mac_sidebar_fold_toggled"
    case .sessionRenamed: "mac_session_renamed"
    case .sidebarFiltered: "mac_sidebar_filtered"
    case .contextCardUsed: "mac_context_card_used"
    case .sessionHoverCardShown: "mac_session_hover_card_shown"
    case .sessionHoverCardPullRequestOpened: "mac_session_hover_card_pull_request_opened"
    case .projectHoverCardShown: "mac_project_hover_card_shown"
    case .usageHoverCardShown: "mac_usage_hover_card_shown"
    case .issuePropertyMenuOpened: "mac_issue_property_menu_opened"
    case .issueSearched: "mac_issue_searched"
    case .homeUsageOpened: "mac_home_usage_opened"
    case .sidebarUsageUsed: "mac_sidebar_usage_used"
    case .agentTabMenuUsed: "mac_agent_tab_menu_used"
    case .agentTabReordered: "mac_agent_tab_reordered"
    case .agentsTableSorted: "mac_agents_table_sorted"
    case .agentsTableMenuUsed: "mac_agents_table_menu_used"
    case .homeCardActed: "mac_home_card_acted"
    case .hostFolderPicked: "mac_host_folder_picked"
    case .tabUsed: "mac_tab_used"
    case .sessionPanelSwitched: "mac_session_panel_switched"
    case .agentCloseConfirmed: "mac_agent_close_confirmed"
    case .menuCommandUsed: "mac_menu_command_used"
    case .shortcutChanged: "mac_shortcut_changed"
    case .gitCommandRefused: "mac_git_command_refused"
    case .menuBarUsed: "mac_menu_bar_used"
    case .menuBarToggled: "mac_menu_bar_toggled"
    case .loginItem: "mac_login_item"
    case .navigatedHistory: "mac_navigated_history"
    case .scratchPadCreated: "mac_scratch_pad_created"
    case .startWorkspacePicked: "mac_start_workspace_picked"
    case .startBranchSwitched: "mac_start_branch_switched"
    case .prefsSupplied: "mac_prefs_supplied"
    case .transcriptLinkOpened: "mac_transcript_link_opened"
    case .transcriptFindUsed: "mac_transcript_find_used"
    case .transcriptCopied: "mac_transcript_copied"
    case .transcriptWorkLogOpened: "mac_transcript_work_log_opened"
    case .imageViewerUsed: "mac_image_viewer_used"
    case .imageFetchFailed: "mac_image_fetch_failed"
    case .messageSourceOpened: "mac_message_source_opened"
    case .referenceCardOpened: "mac_reference_card_opened"
    case .teammateThreadOpened: "mac_teammate_thread_opened"
    case .designLayerSelected: "mac_design_layer_selected"
    case .messageAction: "mac_message_action"
    case .inputUsed: "mac_input_used"
    case .terminalUsed: "mac_terminal_used"
    case .terminalReplayed: "mac_terminal_replayed"
    case .terminalFindUsed: "mac_terminal_find_used"
    case .runtimeTargetPicked: "mac_runtime_target_picked"
    case .deviceWatched: "mac_device_watched"
    case .devicePopoutOpened: "mac_device_popout_opened"
    case .videoInputShown: "mac_video_input_shown"
    case .macAppMirrorStarted: "mac_app_mirror_started"
    case .macAppsToggled: "mac_apps_toggled"
    case .panelToggled: "mac_panel_toggled"
    case .panelDocked: "mac_panel_docked"
    case .panelTabOpened: "mac_panel_tab_opened"
    case .artifactOpened: "mac_artifact_opened"
    case .devicePower: "mac_device_power"
    case .easSessionStartPrompted: "mac_eas_session_start_prompted"
    case .browserUsed: "mac_browser_used"
    case .inspectionUsed: "mac_inspection_used"
    case .elementPicked: "mac_element_picked"
    case .pickedElementsSent: "mac_picked_elements_sent"
    case .imageEdited: "mac_image_edited"
    case .gitUsed: "mac_git_used"
    case .gitRecoveryUsed: "mac_git_recovery_used"
    case .gitDialogClosed: "mac_git_dialog_closed"
    case .gitSidebarFiltered: "mac_git_sidebar_filtered"
    case .gitViewPicked: "mac_git_view_picked"
    case .diffLayoutChanged: "mac_diff_layout_changed"
    case .diffOptionChanged: "mac_diff_option_changed"
    case .hostsUsed: "mac_hosts_used"
    case .portForwarded: "mac_port_forwarded"
    case .pullRequestActed: "mac_pull_request_acted"
    case .pullRequestChecksUsed: "mac_pull_request_checks_used"
    case .accountJoinActed: "mac_account_join_acted"
    case .accountReset: "mac_account_reset"
    case .accountMemberAuth: "mac_account_member_auth"
    case .accountLocalHost: "mac_account_local_host"
    case .accountRemovedNotice: "mac_account_removed_notice"
    case .accountSignInCancelled: "mac_account_sign_in_cancelled"
    case .accountMemberChanged: "mac_account_member_changed"
    case .deviceNameChanged: "mac_device_name_changed"
    case .paletteCommandRun: "mac_palette_command_run"
    case .handoffContinued: "mac_handoff_continued"
    case .onboardingStep: "mac_onboarding_step"
    case .prereqFixed: "mac_prereq_fixed"
    case .projectAdded: "mac_project_added"
    case .argusJsonGenerated: "mac_argus_json_generated"
    case .projectSettingsSaved: "mac_project_settings_saved"
    case .settingsChanged: "mac_settings_changed"
    case .remoteSettingChanged: "mac_remote_setting_changed"
    case .remoteAccessConsent: "mac_remote_access_consent"
    case .pairing: "mac_pairing"
    case .remoteDeviceManaged: "mac_remote_device_managed"
    case .routeUpgraded: "mac_route_upgraded"
    case .huddleUsed: "mac_huddle_used"
    case .automationEdited: "mac_automation_edited"
    case .automationOverviewUsed: "mac_automation_overview_used"
    case .runActed: "mac_run_acted"
    case .proposalHandled: "mac_proposal_handled"
    case .inboxFiltered: "mac_inbox_filtered"
    case .teammatesNowOpened: "mac_teammates_now_opened"
    case .memoryEdited: "mac_memory_edited"
    case .diffReviewed: "mac_diff_reviewed"
    case .diffScoped: "mac_diff_scope_changed"
    case .timelineOpened: "mac_timeline_opened"
    case .lineAttributionShown: "mac_line_attribution_shown"
    case .reviewGuideUsed: "mac_review_guide_used"
    case .editorFileOpened: "mac_editor_file_opened"
    case .editorFileSaved: "mac_editor_file_saved"
    case .editorConflictResolved: "mac_editor_conflict_resolved"
    case .editorExternalReload: "mac_editor_external_reload"
    case .editorHighlightUnavailable: "mac_editor_highlight_unavailable"
    case .editorSearchRun: "mac_editor_search_run"
    case .editorAskAgent: "mac_editor_ask_agent"
    case .editorCompletionAccepted: "mac_editor_completion_accepted"
    case .editorCommand: "mac_editor_command"
    case .editorQuickOpenUsed: "mac_editor_quick_open_used"
    case .editorBlameCommitOpened: "mac_editor_blame_commit_opened"
    case .editorFileAction: "mac_editor_file_action"
    case .previewOpened: "mac_preview_opened"
    case .mermaidRendered: "mac_mermaid_rendered"
    case .codeCopied: "mac_code_copied"
    }
  }

  var properties: [String: Any] {
    switch self {
    case .launched:
      [:]
    case .accountMemberAuth(let outcome):
      ["outcome": outcome.rawValue]
    case .accountLocalHost(let outcome):
      ["outcome": outcome.rawValue]
    case .accountRemovedNotice(let action):
      ["action": action.rawValue]
    case .accountSignInCancelled(let provider):
      ["provider": provider.rawValue]
    case .quit(let hadRunningAgents):
      ["had_running_agents": hadRunningAgents]
    case .hostStarted(let restarts):
      ["restarts": restarts]
    case .hostCrashed(let exitCode, let attempt):
      ["exit_code": exitCode, "attempt": attempt]
    case .hostFailed(let crashes):
      ["crashes": crashes]
    case .hostLockConflict(let holder):
      ["holder": holder.rawValue]
    case .hostHandover(let holder, let success):
      ["holder": holder.rawValue, "success": success]
    case .hostConnected(let mode, let holder):
      ["mode": mode.rawValue, "holder": holder?.rawValue].compactMapValues { $0 }
    case .hostFeatureUnsupported(let method):
      ["method": method]
    case .screenViewed(let screen):
      ["screen": screen]
    case .linkOpened(let screen, let outcome):
      ["screen": screen, "outcome": outcome.rawValue]
    case .chatHistoryUsed(let action):
      ["action": action.rawValue]
    case .branchRenamed(let success):
      ["success": success]
    case .sidebarProjectToggled(let collapsed), .sidebarFolderToggled(let collapsed):
      ["collapsed": collapsed]
    case .sidebarProjectPulled(let success):
      ["success": success]
    case .sidebarFoldToggled(let expanded, let done, let snoozed):
      ["expanded": expanded, "done": done, "snoozed": snoozed]
    case .sessionRenamed(let kind):
      ["kind": kind.rawValue]
    case .sidebarFiltered(let kind):
      ["kind": kind.rawValue]
    case .contextCardUsed(let action, let linkedRepo):
      ["action": action.rawValue, "linked_repo": linkedRepo]
    case .sessionHoverCardShown(let hasChanges, let hasPullRequest):
      ["has_changes": hasChanges, "has_pull_request": hasPullRequest]
    case .sessionHoverCardPullRequestOpened:
      [:]
    case .projectHoverCardShown(let hasSessions):
      ["has_sessions": hasSessions]
    case .usageHoverCardShown(let level):
      ["level": level]
    case .issuePropertyMenuOpened(let property, let via):
      ["property": property.rawValue, "via": via.rawValue]
    case .issueSearched(let results):
      ["result_bucket": results]
    case .homeUsageOpened(let level):
      ["level": level]
    case .sidebarUsageUsed(let action):
      ["action": action.rawValue]
    case .agentTabMenuUsed(let action):
      ["action": action]
    case .agentTabReordered:
      [:]
    case .agentsTableSorted(let column, let ascending):
      ["column": column.rawValue, "ascending": ascending]
    case .agentsTableMenuUsed(let action, let count):
      ["action": action.rawValue, "count": count]
    case .homeCardActed(let card, let action):
      ["card": card.rawValue, "action": action.rawValue]
    case .hostFolderPicked(let stage):
      ["stage": stage.rawValue]
    case .tabUsed(let action):
      ["action": action.rawValue]
    case .sessionPanelSwitched(let panel, let via):
      ["panel": panel, "via": via.rawValue]
    case .agentCloseConfirmed(let closed, let running):
      ["closed": closed, "running": running]
    case .menuCommandUsed(let action, let via):
      ["action": action.rawValue, "via": via.rawValue]
    case .gitCommandRefused(let action, let reason, let via):
      ["action": action.rawValue, "reason": reason.rawValue, "via": via.rawValue]
    case .shortcutChanged(let action, let command, let conflict):
      (["action": action.rawValue, "command": command, "conflict": conflict] as [String: Any?]).compactMapValues { $0 }
    case .menuBarUsed(let action):
      ["action": action.rawValue]
    case .menuBarToggled(let shown, let via, let serverInstalled):
      ["shown": shown, "via": via.rawValue, "server_installed": serverInstalled]
    case .loginItem(let enabled, let status):
      ["enabled": enabled, "status": status.rawValue]
    case .navigatedHistory(let direction, let via):
      ["direction": direction.rawValue, "via": via.rawValue]
    case .prefsSupplied(let keys):
      ["keys": keys]
    case .scratchPadCreated, .startBranchSwitched:
      [:]
    case .startWorkspacePicked(let workspace):
      ["workspace": workspace]
    case .transcriptLinkOpened(let action, let relative):
      ["action": action.rawValue, "relative": relative]
    case .transcriptFindUsed(let matches, let navigated):
      ["matches_bucket": matches, "navigated": navigated]
    case .transcriptCopied(let span):
      ["span": span.rawValue]
    case .transcriptWorkLogOpened(let working):
      ["working": working]
    case .imageViewerUsed(let action):
      ["action": action.rawValue]
    case .imageFetchFailed(let reason, let source, let retry, let sizeBucket):
      ["reason": reason.rawValue, "source": source.rawValue, "retry": retry, "size_bucket": sizeBucket]
    case .messageSourceOpened(let source):
      ["source": source.rawValue]
    case .referenceCardOpened(let kind):
      ["kind": kind.rawValue]
    case .teammateThreadOpened(let surface):
      ["surface": surface.rawValue]
    case .designLayerSelected(let source):
      ["source": source.rawValue]
    case .messageAction(let action, let role, let success):
      ["action": action.rawValue, "role": role.rawValue, "success": success]
    case .inputUsed(let affordance):
      ["affordance": affordance]
    case .terminalUsed(let action):
      ["action": action.rawValue]
    case .terminalReplayed(let bytes, let truncated):
      ["bytes_bucket": bytes, "truncated": truncated]
    case .terminalFindUsed(let matches, let navigated):
      ["matches_bucket": matches, "navigated": navigated]
    case .runtimeTargetPicked(let platform):
      ["platform": platform]
    case .deviceWatched(let platform, let durationMs, let interacted):
      ["platform": platform, "duration_ms": durationMs, "interacted": interacted]
    case .videoInputShown(let outcome):
      ["outcome": outcome.rawValue]
    case .macAppMirrorStarted(let success, let missingPermission):
      ["success": success, "missing_permission": missingPermission?.rawValue ?? "none"]
    case .macAppsToggled(let enabled):
      ["enabled": enabled]
    case .devicePopoutOpened(let platform):
      ["platform": platform]
    case .panelToggled(let shown, let via):
      ["shown": shown, "via": via.rawValue]
    case .panelDocked(let position, let via):
      ["position": position.rawValue, "via": via.rawValue]
    case .panelTabOpened(let kind, let via):
      ["kind": kind.rawValue, "via": via.rawValue]
    case .artifactOpened(let via):
      ["via": via.rawValue]
    case .devicePower(let action, let platform):
      ["action": action.rawValue, "platform": platform]
    case .easSessionStartPrompted(let outcome):
      ["outcome": outcome.rawValue]
    case .browserUsed(let action):
      ["action": action.rawValue]
    case .inspectionUsed(let action, let success):
      ["action": action.rawValue, "success": success]
    case .elementPicked(let source, let success):
      ["source": source.rawValue, "success": success]
    case .pickedElementsSent(let hasNote):
      ["has_note": hasNote]
    case .imageEdited(let edits, let isFrame):
      [
        "rotated": edits.kinds.contains(.rotate), "cropped": edits.kinds.contains(.crop),
        "pins": edits.kinds.contains(.pin), "boxes": edits.kinds.contains(.box), "arrows": edits.kinds.contains(.arrow),
        "strokes": edits.kinds.contains(.stroke), "redactions": edits.kinds.contains(.redact), "frame": isFrame,
      ]
    case .gitUsed(let action, let scope, let remote, let success):
      ["action": action.rawValue, "scope": scope, "remote": remote, "success": success]
    case .gitRecoveryUsed(let kind, let action):
      ["kind": kind, "action": action]
    case .gitDialogClosed(let dialog, let submitted):
      ["dialog": dialog, "submitted": submitted]
    case .gitSidebarFiltered(let matched):
      ["matched": matched]
    case .gitViewPicked(let view, let via):
      ["view": view, "via": via.rawValue]
    case .diffLayoutChanged(let layout, let via):
      ["layout": layout, "via": via.rawValue]
    case .diffOptionChanged(let option, let value, let via):
      ["option": option.rawValue, "value": value, "via": via.rawValue]
    case .hostsUsed(let action, let success):
      ["action": action.rawValue, "success": success]
    case .pullRequestActed(let action):
      ["action": action.rawValue]
    case .pullRequestChecksUsed(let action, let surface):
      ["action": action.rawValue, "surface": surface.rawValue]
    case .accountJoinActed(let action, let role):
      ["action": action.rawValue, "role": role.rawValue]
    case .accountReset(let action):
      ["action": action.rawValue]
    case .accountMemberChanged(let action, let role):
      ["action": action.rawValue, "role": role.rawValue]
    case .deviceNameChanged(let source, let linked):
      ["source": source.rawValue, "linked": linked]
    case .paletteCommandRun(let section):
      ["section": section.lowercased()]
    case .handoffContinued(let matched):
      ["matched": matched]
    case .onboardingStep(let step, let skipped):
      ["step": step, "skipped": skipped]
    case .prereqFixed(let prereq, let success):
      ["prereq": prereq, "success": success]
    case .projectAdded(let source):
      ["source": source.rawValue]
    case .argusJsonGenerated(let method, let outcome):
      ["method": method.rawValue, "outcome": outcome.rawValue]
    case .projectSettingsSaved(let changed, let personal, let success):
      ["changed_bucket": changed, "personal": personal, "success": success]
    case .settingsChanged(let setting):
      ["section": setting.section.rawValue, "setting": setting.rawValue]
    case .remoteSettingChanged(let setting, let on):
      on.map { ["setting": setting.rawValue, "on": $0] } ?? ["setting": setting.rawValue]
    case .remoteAccessConsent(let confirmed):
      ["confirmed": confirmed]
    case .pairing(let stage, let client):
      ["stage": stage.rawValue, "client": client]
    case .remoteDeviceManaged(let action, let success):
      ["action": action.rawValue, "success": success]
    case .routeUpgraded(let from, let to):
      ["from": from.rawValue, "to": to.rawValue]
    case .portForwarded(let action, let via, let success):
      ["action": action.rawValue, "via": via.rawValue, "success": success]
    case .huddleUsed(let action, let hasDevice):
      ["action": action.rawValue, "has_device": hasDevice]
    case .automationEdited(let action):
      ["action": action.rawValue]
    case .automationOverviewUsed(let action, let page):
      page.map { ["action": action.rawValue, "page": $0.rawValue] } ?? ["action": action.rawValue]
    case .runActed(let action):
      ["action": action.rawValue]
    case .proposalHandled(let action):
      ["action": action.rawValue]
    case .inboxFiltered(let field):
      ["by": field.rawValue]
    case .teammatesNowOpened(let part):
      ["part": part.rawValue]
    case .memoryEdited(let action):
      ["action": action.rawValue]
    case .diffReviewed(let action, let comments):
      ["action": action.rawValue, "comment_count": comments]
    case .diffScoped(let scope):
      ["scope": scope.rawValue]
    case .timelineOpened(let turns):
      ["turn_count": turns]
    case .lineAttributionShown(let surface, let files):
      ["surface": surface.rawValue, "files_bucket": LineAttribution.filesBucket(files)]
    case .reviewGuideUsed(let action, let stops):
      ["action": action.rawValue, "stop_count": stops]
    case .editorFileOpened(let source, let language, let sizeBucket, let readOnly):
      ["source": source.rawValue, "language": language, "size_bucket": sizeBucket, "read_only": readOnly]
    case .editorFileSaved(let formatted, let formatter, let hadConflict):
      ["formatted": formatted, "formatter": formatter.rawValue, "had_conflict": hadConflict]
    case .editorConflictResolved(let action):
      ["action": action.rawValue]
    case .editorExternalReload(let agentRunning):
      ["agent_running": agentRunning]
    case .editorHighlightUnavailable(let language, let reason):
      ["language": language, "reason": reason]
    case .editorSearchRun(let scope, let regex, let resultBucket, let truncated):
      ["scope": scope.rawValue, "regex": regex, "result_bucket": resultBucket, "truncated": truncated]
    case .editorAskAgent(let source, let startedAgent):
      ["source": source.rawValue, "started_agent": startedAgent]
    case .editorCompletionAccepted(let language):
      ["language": language]
    case .editorCommand(let command):
      ["command": command]
    case .editorQuickOpenUsed(let mode, let result):
      ["mode": mode.rawValue, "result": result.rawValue]
    case .editorBlameCommitOpened(let source):
      ["source": source.rawValue]
    case .editorFileAction(let action, let target, let success, let source, let count):
      (["action": action.rawValue, "target": target.rawValue, "success": success, "source": source?.rawValue, "count": count]
        as [String: Any?]).compactMapValues { $0 }
    case .previewOpened(let kind):
      ["kind": kind.rawValue]
    case .mermaidRendered(let failed):
      ["failed": failed]
    case .codeCopied(let surface):
      ["surface": surface.rawValue]
    }
  }

  /// A count as a bucket, never the number itself.
  static func countBucket(_ count: Int) -> String {
    switch count {
    case 0: "0"
    case 1..<10: "1-9"
    case 10..<100: "10-99"
    default: "100+"
    }
  }

  static func byteBucket(_ count: Int) -> String {
    switch count {
    case 0: "0"
    case 1..<4096: "<4k"
    case 4096..<65536: "<64k"
    default: "64k+"
    }
  }
}

extension MacTelemetryEvent.HostsAction {
  init(_ action: RemoteHostsStore.Action) {
    self = Self(rawValue: action.rawValue) ?? .attach
  }
}
