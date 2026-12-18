import ArgusCore
import Foundation

/// The props' enums, kept apart from the catalog so it stays readable.
extension MacTelemetryEvent {
  /// Where line attribution marks were drawn.
  enum LineAttributionSurface: String {
    case diff
    case code
  }

  enum VideoInputOutcome: String {
    case started
    case denied
    case failed
  }

  enum PullRequestAction: String {
    case open
    case merge
    case comment
    case close
    case fill
  }

  enum ProjectSource: String {
    case openPanel = "open_panel"
    case example
    case recent
  }

  enum ArgusJsonMethod: String {
    case quick
    case claude
    case conductor
  }

  enum ArgusJsonOutcome: String {
    case saved
    case discarded
    case failed
  }

  enum RemoteSetting: String {
    case enabled
    case managedTunnel = "managed_tunnel"
    case legacyTunnels = "legacy_tunnels"
    case notifyWhenFocused = "notify_when_focused"
    case lanWebClient = "lan_web_client"
    case keepAwake = "keep_awake"
    case mcpClients = "mcp_clients"
    case push
    case pushContact = "push_contact"
  }

  enum PairingStage: String {
    case started
    case confirmed
    case completed
    case cancelled
    case failed
  }

  enum RemoteDeviceAction: String {
    case grants
    case revoke
    case testPush = "test_push"
  }

  enum HuddleAction: String {
    case start
    case blocked
    case stop
    case approve
    case deny
    case remove
    case say
    case copyInvite = "copy_invite"
  }

  enum LinkOutcome: String {
    /// Its screen was there to open.
    case direct
    /// It named a session whose host connected later.
    case waited
    /// Its session never turned up.
    case abandoned
  }

  enum HomeCard: String {
    case notifications
    case recentProject = "recent_project"
    case legacySecrets = "legacy_secrets"
  }

  enum SidebarUsageAction: String {
    case pin
    case unpin
    case open
  }

  enum HomeCardAction: String {
    case open
    case dismiss
    case fixed
    case failed
  }

  /// What was used on an automation's Overview.
  enum AutomationOverviewAction: String {
    case sentenceLink = "sentence_link"
    case stripRun = "strip_run"
    case statusAction = "status_action"
    case firstRun = "first_run"
    case showAll = "show_all"
  }

  enum TabAction: String {
    case open
    case close
    case `switch`
  }

  /// How a session's Agent / Code / Git switch was made.
  enum PanelSwitchSource: String {
    case card
    case menu
    case shortcut
    case palette
  }

  /// A keyboard command from the Agent, Git, File or View menu.
  enum ShortcutChangeAction: String {
    case rebind
    case clear
    case reset
    case resetAll = "reset_all"
  }

  enum MenuCommandAction: String {
    case newAgent = "new_agent"
    case nextAgent = "next_agent"
    case previousAgent = "previous_agent"
    case selectAgent = "select_agent"
    case interruptAgent = "interrupt_agent"
    case focusComposer = "focus_composer"
    case quickSwitcher = "quick_switcher"
    case goHome = "go_home"
    case goToScreen = "go_to_screen"
    case gitFetch = "git_fetch"
    case gitPull = "git_pull"
    case gitPush = "git_push"
    case gitBranch = "git_branch"
    case gitMerge = "git_merge"
    case gitRebase = "git_rebase"
    case gitCreatePullRequest = "git_create_pull_request"
    case gitCommit = "git_commit"
    case gitStash = "git_stash"
    case gitSnapshot = "git_snapshot"
    case gitUndo = "git_undo"
  }

  /// Why a git command from a menu, key or button didn't run.
  enum GitRefusalReason: String {
    case unsupported, busy
    case noRemote = "no_remote"
    case noBranch = "no_branch"
    case noChanges = "no_changes"
    case cannotCommit = "cannot_commit"
    case nothingToUndo = "nothing_to_undo"
    case notReady = "not_ready"
  }

  /// The menu-bar item's menu.
  enum MenuBarAction: String {
    case openApp = "open_app"
    case openAgent = "open_agent"
    case pair
    case link
    case approveJoin = "approve_join"
    case denyJoin = "deny_join"
    case openSettings = "open_settings"
    case checkForUpdates = "check_for_updates"
    case restartHost = "restart_host"
    case quit
  }

  enum MenuBarToggleSource: String {
    case settings
    /// ⌘-dragged off the menu bar.
    case menuBar = "menu_bar"
  }

  enum LoginItemStatus: String {
    case enabled
    case requiresApproval = "requires_approval"
    case off
  }

  enum HistoryDirection: String {
    case back
    case forward
  }

  /// What moved through history: the toolbar chevrons, ⌘[ / ⌘] (or ⌃- / ⌃⇧- in
  /// the code view), a click on the Go menu item or palette entry, or a mouse's side buttons.
  enum HistorySource: String {
    case button
    case shortcut
    case menu
    case palette
    case mouse
    case swipe
  }

  /// What put an Artifact in the side panel: the agent publishing or opening it, its card in the chat, or the panel's list.
  enum ArtifactSource: String {
    case auto
    case chat
    case panel
  }

  /// Where the side panel was docked right or bottom from.
  enum PanelDockSource: String {
    case settings
    case menu
    /// The dock button in the panel's own tab strip.
    case tabStrip = "tab_strip"
    case palette
  }

  /// Where the side panel was shown, hidden or given a tab from.
  enum PanelSource: String {
    /// The toolbar's panel button, or the panel's own close button.
    case button
    case shortcut
    case menu
    case palette
    /// The panel's "+" menu (a click or its letter key).
    case tabMenu = "tab_menu"
    /// Something that wants its output in view: a run command, a runtime's row.
    case action
    /// A row of the session's context card.
    case contextCard = "context_card"
  }

  /// Whether a menu command came from its key equivalent or a click.
  enum MenuCommandSource: String {
    case menu
    case shortcut
  }

  enum FolderPickStage: String {
    case opened
    case picked
    case cancelled
  }

  enum ChatHistoryAction: String {
    case search
    case view
    case resume
    case delete
    case clear
  }
}
