import Foundation

/// The RPC envelopes, mirroring `packages/remote-protocol/src/messages.ts`.
///
/// `seq` is per connection, per direction, strictly increasing; both sides drop
/// anything at or below the last one seen.

/// Methods this client sends. A strict subset of the host's `REMOTE_METHODS`.
public enum RemoteMethod: String, Codable, Sendable {
  case hostEndpoints = "host.endpoints"
  case accountStatus = "account.status"
  case accountRequestLink = "account.request_link"
  case accountSync = "account.sync"

  case projectsList = "projects.list"
  case sessionsList = "sessions.list"
  case sessionsViewing = "sessions.viewing"
  case sessionsStartOptions = "sessions.start_options"
  case scratchPadsList = "scratch_pads.list"
  case scratchPadsCreate = "scratch_pads.create"
  case triageStart = "triage.start"
  case sessionsCreate = "sessions.create"
  case sessionsDelete = "sessions.delete"
  case sessionsRename = "sessions.rename"
  case sessionsRenameBranch = "sessions.rename_branch"
  case sessionsMakeCrossProject = "sessions.make_cross_project"
  case sessionsSetBaseBranch = "sessions.set_base_branch"
  case sessionsRetrySetup = "sessions.retry_setup"
  case sessionsMarkReady = "sessions.mark_ready"
  case sessionsWatchPullRequest = "sessions.watch_pull_request"
  case sessionsSettle = "sessions.settle"
  case sessionsSetStatus = "sessions.set_status"
  case sessionsSetUnread = "sessions.set_unread"
  case sessionsSetMuted = "sessions.set_muted"
  case sessionsArchive = "sessions.archive"
  case sessionsSnooze = "sessions.snooze"
  case sessionsPause = "sessions.pause"
  case sessionsResume = "sessions.resume"
  case sessionsFiles = "sessions.files"
  case sessionsResolveMentionPath = "sessions.resolve_mention_path"
  case sessionsUploadAttachment = "sessions.upload_attachment"
  case filesRead = "files.read"
  case filesReadBytes = "files.read_bytes"
  case mcpAppForTool = "mcp.app_for_tool"
  case filesReadRange = "files.read_range"
  case filesSearch = "files.search"
  case filesSearchCancel = "files.search_cancel"
  case sessionsGitStatus = "sessions.git_status"
  case terminalsList = "terminals.list"
  case terminalsRead = "terminals.read"
  case terminalsScrollback = "terminals.scrollback"
  case sessionsBranches = "sessions.branches"
  case projectsBaseBranches = "projects.base_branches"
  case projectsRemove = "projects.remove"
  case projectsCreateFolder = "projects.create_folder"
  case projectsRenameFolder = "projects.rename_folder"
  case projectsDeleteFolder = "projects.delete_folder"
  case projectsMoveToFolder = "projects.move_to_folder"
  case projectsReorder = "projects.reorder"
  case projectsReorderFolder = "projects.reorder_folder"
  case projectsSetFolderAppearance = "projects.set_folder_appearance"
  case projectsSetColor = "projects.set_color"
  case projectsSetMuted = "projects.set_muted"
  case sessionsCheckout = "sessions.checkout"
  case sessionsCreateBranch = "sessions.create_branch"
  case sessionsDeleteBranch = "sessions.delete_branch"
  case sessionsBranchLog = "sessions.branch_log"
  case sessionsCommitDiff = "sessions.commit_diff"
  case sessionsCompareBranches = "sessions.compare_branches"
  case sessionsBranchPrUrl = "sessions.branch_pr_url"
  case sessionsMergeBranch = "sessions.merge_branch"
  case sessionsRebaseCurrent = "sessions.rebase_current"
  case sessionsPushBranch = "sessions.push_branch"
  case sessionsPull = "sessions.pull"
  case sessionsRenameLocalBranch = "sessions.rename_local_branch"
  case sessionsPinBranch = "sessions.pin_branch"
  case sessionsDiff = "sessions.diff"
  case sessionsViewedFiles = "sessions.viewed_files"
  case sessionsSetFileViewed = "sessions.set_file_viewed"
  case sessionsTurns = "sessions.turns"
  case sessionsDiffRange = "sessions.diff_range"
  case sessionsStack = "sessions.stack"
  case sessionsTimeline = "sessions.timeline"
  case sessionsLineAttribution = "sessions.line_attribution"
  case sessionsRestoreTurn = "sessions.restore_turn"
  case sessionsUndoRestore = "sessions.undo_restore"
  case sessionsCommit = "sessions.commit"
  case sessionsDraftCommitMessage = "sessions.draft_commit_message"
  case sessionsCommitIdentity = "sessions.commit_identity"
  case sessionsPush = "sessions.push"
  case sessionsMergeBlockers = "sessions.merge_blockers"
  case sessionsMergeConflicts = "sessions.merge_conflicts"
  case sessionsFixConflicts = "sessions.fix_conflicts"
  case sessionsMergeBase = "sessions.merge_base"
  case sessionsCreateCompare = "sessions.create_compare"
  case sessionsCompare = "sessions.compare"
  case sessionsCompareScreenshot = "sessions.compare_screenshot"
  case sessionsKeepCompare = "sessions.keep_compare"
  case sessionsRestack = "sessions.restack"
  case sessionsLandStack = "sessions.land_stack"
  case sessionsStashes = "sessions.stashes"
  case sessionsStashApply = "sessions.stash_apply"
  case sessionsStashDrop = "sessions.stash_drop"
  case sessionsTags = "sessions.tags"

  case agentsList = "agents.list"
  case agentsStatus = "agents.status"
  case agentsTranscript = "agents.transcript"
  case agentsImage = "agents.image"
  case agentsStopped = "agents.stopped"
  case agentsStoppedTranscript = "agents.stopped_transcript"
  case agentsStoppedImage = "agents.stopped_image"
  case agentsCapabilities = "agents.capabilities"
  case agentsMcpStatus = "agents.mcp_status"
  case agentsMcpServer = "agents.mcp_server"
  case agentsSend = "agents.send"
  case agentsInterrupt = "agents.interrupt"
  case agentsDismissLimitResume = "agents.dismiss_limit_resume"
  case agentsLimitHandoff = "agents.limit_handoff"
  case agentsHandoffToAccount = "agents.handoff_to_account"
  case agentsStop = "agents.stop"
  case agentsSetTitle = "agents.set_title"
  case agentsSetModel = "agents.set_model"
  case agentsSetClaudeAccount = "agents.set_claude_account"
  case agentsSetPermissionMode = "agents.set_permission_mode"
  case agentsSetEffort = "agents.set_effort"
  case agentsSetPinned = "agents.set_pinned"
  case agentsSpawn = "agents.spawn"
  case agentsResume = "agents.resume"
  case agentsQueueList = "agents.queue_list"
  case agentsQueueAdd = "agents.queue_add"
  case agentsQueueRemove = "agents.queue_remove"
  case agentsQueueUpdate = "agents.queue_update"
  case agentsQueueSendNow = "agents.queue_send_now"
  /// The agent's unsent composer draft, shared by every device.
  case agentsDraftGet = "agents.draft_get"
  case agentsDraftSetText = "agents.draft_set_text"
  case agentsDraftAddImages = "agents.draft_add_images"
  case agentsDraftRemoveImage = "agents.draft_remove_image"
  case agentsDraftSetImageEdits = "agents.draft_set_image_edits"
  case agentsDraftSetElements = "agents.draft_set_elements"
  case agentsDraftClear = "agents.draft_clear"
  case agentsRewind = "agents.rewind"
  case agentsFork = "agents.fork"
  case agentsContinueOnRunner = "agents.continue_on_runner"
  case agentsSwitchRunner = "agents.switch_runner"
  case agentsTransfer = "agents.transfer"
  case agentsAskSide = "agents.ask_side"
  case agentsHistorySearch = "agents.history_search"
  case agentsHistoryDelete = "agents.history_delete"
  case agentsExport = "agents.export"

  case integrationsList = "integrations.list"
  case integrationsConnectKey = "integrations.connect_key"
  case integrationsDisconnect = "integrations.disconnect"
  case linearIssues = "linear.issues"
  case linearIssue = "linear.issue"
  case linearUpdateIssue = "linear.update_issue"
  case linearComment = "linear.comment"
  case figmaFrameDetails = "figma.frame_details"
  case designCompare = "design.compare"
  case slackStatus = "slack.status"
  case slackManifest = "slack.manifest"
  case slackConnect = "slack.connect"
  case slackDisconnect = "slack.disconnect"

  case githubPullRequests = "github.pull_requests"
  case githubPullRequest = "github.pull_request"
  case githubCreatePullRequest = "github.create_pull_request"
  case githubMergePullRequest = "github.merge_pull_request"
  case githubCommentPullRequest = "github.comment_pull_request"
  case githubPullRequestTemplate = "github.pull_request_template"
  case githubFillPullRequest = "github.fill_pull_request"
  case githubPullRequestDiff = "github.pull_request_diff"
  case githubPullRequestViewedFiles = "github.pull_request_viewed_files"
  case githubSetPullRequestFileViewed = "github.set_pull_request_file_viewed"
  case githubReviewPullRequest = "github.review_pull_request"
  case githubClosePullRequest = "github.close_pull_request"
  case githubReopenPullRequest = "github.reopen_pull_request"
  case githubReadyPullRequest = "github.ready_pull_request"
  case githubDeletePullRequestBranch = "github.delete_pull_request_branch"
  case githubTogglePullRequestReaction = "github.toggle_pull_request_reaction"
  case githubResolvePullRequestConflicts = "github.resolve_pull_request_conflicts"
  case githubMarkPullRequestVisited = "github.mark_pull_request_visited"
  case githubEditPullRequestBody = "github.edit_pull_request_body"

  case reviewGuidesGet = "review_guides.get"
  case reviewGuidesGenerate = "review_guides.generate"
  case reviewGuidesAsk = "review_guides.ask"

  case permissionRespond = "permission.respond"
  case secretRespond = "secret.respond"

  case deviceRename = "device.rename"
  case deviceCapabilities = "device.capabilities"
  case devicePushInfo = "device.push_info"
  case deviceRegisterPush = "device.register_push"
  case deviceUnregisterPush = "device.unregister_push"
  case deviceSetNotifications = "device.set_notifications"
  case liveActivitySnapshot = "live_activity.snapshot"
  case liveActivityRegister = "live_activity.register"
  case liveActivityUnregister = "live_activity.unregister"

  case devicesList = "devices.list"
  case deviceHostsList = "device_hosts.list"
  case deviceHostsStartEasSession = "device_hosts.start_eas_session"
  case deviceHostsStopEasSession = "device_hosts.stop_eas_session"
  case devicesClaim = "devices.claim"
  case devicesRelease = "devices.release"
  case devicesClaimStatus = "devices.claim_status"
  case devicesWatch = "devices.watch"
  case devicesUnwatch = "devices.unwatch"
  case devicesState = "devices.state"
  case devicesSetOrientation = "devices.set_orientation"
  case devicesSetFold = "devices.set_fold"
  case devicesRestart = "devices.restart"
  case devicesAndroidDiscover = "devices.android_discover"
  case devicesAndroidPair = "devices.android_pair"
  case devicesAndroidConnect = "devices.android_connect"
  case devicesAndroidDisconnect = "devices.android_disconnect"
  case devicesToolState = "devices.tool_state"
  case devicesTool = "devices.tool"
  case devicesBoot = "devices.boot"
  case devicesShutdown = "devices.shutdown"
  case devicesTouch = "devices.touch"
  case devicesButton = "devices.button"
  case devicesKeyboard = "devices.keyboard"
  case devicesText = "devices.text"

  case browserWatch = "browser.watch"
  case browserUnwatch = "browser.unwatch"

  case automationsList = "automations.list"
  case automationsRuns = "automations.runs"
  case automationsRun = "automations.run"
  case automationsGet = "automations.get"
  case automationsSources = "automations.sources"
  case automationsRunners = "automations.runners"
  case automationsCreate = "automations.create"
  case automationsUpdate = "automations.update"
  case automationsRevisePlaybook = "automations.revise_playbook"
  case automationsDelete = "automations.delete"
  case automationsMemories = "automations.memories"
  case automationsSaveMemory = "automations.save_memory"
  case automationsDeleteMemory = "automations.delete_memory"
  case teammatesMemories = "teammates.memories"
  case teammatesSaveMemory = "teammates.save_memory"
  case teammatesDeleteMemory = "teammates.delete_memory"
  case automationsSetEnabled = "automations.set_enabled"
  case automationsRotateWebhook = "automations.rotate_webhook"
  case automationsFollowAdd = "automations.follow_add"
  case automationsFollowExtend = "automations.follow_extend"
  case automationsFollowRemove = "automations.follow_remove"
  case automationsFollowCatchUp = "automations.follow_catch_up"
  case automationsRunNow = "automations.run_now"
  case automationsRunScratch = "automations.run_scratch"
  case automationsScratchRuns = "automations.scratch_runs"
  case automationsSaveScratchRun = "automations.save_scratch_run"
  case automationsCancelRun = "automations.cancel_run"
  case automationsMarkRunRead = "automations.mark_run_read"
  case automationsRunFeedback = "automations.run_feedback"
  case automationsDeleteRun = "automations.delete_run"
  case automationsCalibration = "automations.calibration"
  case automationsDraft = "automations.draft"
  case automationsDefaultAutonomy = "automations.default_autonomy"
  case automationsSetDefaultAutonomy = "automations.set_default_autonomy"
  case worktreesCleanupPreview = "worktrees.cleanup_preview"
  case worktreesCleanupRun = "worktrees.cleanup_run"
  case worktreesSetCleanupPolicy = "worktrees.set_cleanup_policy"
  case diskUsage = "disk.usage"
  case diskReclaim = "disk.reclaim"
  case diskSetPolicy = "disk.set_policy"

  case proposalsList = "proposals.list"
  case proposalsAccept = "proposals.accept"
  case proposalsDismiss = "proposals.dismiss"
  case proposalsResolve = "proposals.resolve"
  case proposalsPerformCleanup = "proposals.perform_cleanup"
  case proposalsCleanupPreview = "proposals.cleanup_preview"
  case proposalsGet = "proposals.get"
  case proposalsRequestRevision = "proposals.request_revision"

  case claudeAccountsList = "claude_accounts.list"
  case runnersAccounts = "runners.accounts"
  case runnersRegistry = "runners.registry"
  case runnersRegistryAdd = "runners.registry_add"
  case runnersRegistryUpdate = "runners.registry_update"
  case runnersRegistryRemove = "runners.registry_remove"
  case claudeAccountsSetActive = "claude_accounts.set_active"
  case claudeAccountsAdd = "claude_accounts.add"
  case claudeAccountsRemove = "claude_accounts.remove"
  case claudeAccountsRename = "claude_accounts.rename"
  case claudeAccountsLoginStart = "claude_accounts.login_start"
  case claudeAccountsLoginCancel = "claude_accounts.login_cancel"
  case claudeAccountsLoginSubmitCode = "claude_accounts.login_submit_code"
  case claudeAccountsLoginStatus = "claude_accounts.login_status"

  case usageLimits = "usage.limits"
  case usageSummary = "usage.summary"
  case usagePrices = "usage.prices"
  case usageSetPrices = "usage.set_prices"
  case usageModelFilter = "usage.model_filter"
  case usageSetModelFilter = "usage.set_model_filter"
  case starPromptGet = "star_prompt.get"
  case starPromptRespond = "star_prompt.respond"
  case runnerUpdatesGet = "runner_updates.get"
  case runnerUpdatesUpdate = "runner_updates.update"
  case runnerUpdatesDismiss = "runner_updates.dismiss"
}

/// Events the gateway pushes. Only those this client acts on are modelled;
/// anything else is ignored rather than treated as an error, so a newer desktop
/// never breaks an older phone.
public enum RemoteEventName: String, Sendable {
  case hostEndpoints = "host.endpoints"
  case agentStatus = "agent.status"
  case agentEvent = "agent.event"
  /// A revisioned change to a subscribed agent's folded transcript.
  case agentTranscript = "agent.transcript"
  /// The block a subscribed agent is writing right now; never stored.
  case agentDraft = "agent.draft"
  case agentQueue = "agent.queue"
  /// Another device changed an agent's unsent composer draft.
  case agentComposerDraft = "agent.composer_draft"
  case agentCapabilities = "agent.capabilities"
  case permissionRequest = "permission.request"
  case permissionCancel = "permission.cancel"
  case deviceState = "device.state"
  case deviceClaim = "device.claim"
  case sessionsChanged = "sessions.changed"
  case projectsChanged = "projects.changed"
  /// A clone's progress, or how it ended.
  case projectsClone = "projects.clone"
  case claudeAccountsChanged = "claude_accounts.changed"
  case claudeAccountsLogin = "claude_accounts.login"
  case usageLimitsChanged = "usage_limits.changed"
  /// The star prompt became due, or was answered on another client.
  case starPromptChanged = "star_prompt.changed"
  /// A custom widget was saved, refreshed or deleted; carries every widget.
  case widgetsChanged = "widgets.changed"
  /// A runner CLI has a newer version, or an update moved on.
  case runnerUpdatesChanged = "runner_updates.changed"
  /// The assistant asked a client to show a route.
  case assistantNavigate = "assistant.navigate"
  case notification = "notification"
  /// Output of a terminal subscribed to as `terminal:<id>`.
  case terminalData = "terminal.data"
  case terminalExit = "terminal.exit"
  /// Matches for a worktree search subscribed to as `code-search:<id>`.
  case filesSearch = "files.search"
  /// A raw host broadcast (`{ channel, args }`), only sent to admin devices.
  case ipc = "ipc"
}

public struct GatewayErrorPayload: Codable, Sendable, Error {
  public var code: String
  public var message: String
  public var data: JSONValue?

  public init(code: String, message: String, data: JSONValue? = nil) {
    self.code = code
    self.message = message
    self.data = data
  }

  /// The host refused on capability grounds, not because the call was wrong.
  public var isCapabilityDenied: Bool { code == "capability_denied" }
  public var isNotFound: Bool { code == "not_found" }
}

/// What this client understands beyond the original wire shapes, declared with
/// `connection.features` first thing on every connection (older hosts reject it, harmlessly).
public enum ClientFeatures {
  public static let method = "connection.features"
  /// Transcript images carry `sha256` and are fetched through `agents.chat_image`.
  public static let imageRefs = "image_refs"
  public static let all = [imageRefs]

  struct Params: Encodable { let features: [String] }

  /// The declaration as a request frame; its answer is never awaited.
  static func request(seq: Int) -> Data? {
    try? ProtocolCodec.encoder.encode(
      RequestEnvelope(seq: seq, id: "features\(seq)", method: method, params: Params(features: all)))
  }
}

public struct RequestEnvelope<Params: Encodable>: Encodable {
  public var type = "req"
  public var seq: Int
  public var id: String
  /// A `RemoteMethod` raw value, or a raw command name for an admin device.
  public var method: String
  public var params: Params

  enum CodingKeys: String, CodingKey {
    case type, seq, id, method, params
  }
}

public struct SubscribeEnvelope: Encodable {
  public var type = "sub"
  public var seq: Int
  public var action: String
  public var agentId: String

  enum CodingKeys: String, CodingKey {
    case type, seq, action
    case agentId = "agent_id"
  }
}

public struct ResponseEnvelope: Decodable, Sendable {
  public var seq: Int
  public var id: String
  public var ok: JSONValue?
  public var error: GatewayErrorPayload?
}

public struct EventEnvelope: Decodable, Sendable {
  public var seq: Int
  public var event: String
  public var agentId: String?
  public var payload: JSONValue

  enum CodingKeys: String, CodingKey {
    case seq, event, payload
    case agentId = "agent_id"
  }
}

/// A frame from the gateway, after decryption and tag removal.
public enum ServerFrame: Sendable {
  case response(ResponseEnvelope)
  case event(EventEnvelope)
  /// A frame we don't model — ignored so a newer desktop never breaks us.
  case unknown
}

public enum ProtocolCodec {
  public static let encoder: JSONEncoder = {
    let e = JSONEncoder()
    e.outputFormatting = [.withoutEscapingSlashes]
    return e
  }()

  public static let decoder = JSONDecoder()

  public static func decodeFrame(_ data: Data) throws -> ServerFrame {
    struct Probe: Decodable { var type: String }
    let probe = try decoder.decode(Probe.self, from: data)
    switch probe.type {
    case "res": return .response(try decoder.decode(ResponseEnvelope.self, from: data))
    case "evt": return .event(try decoder.decode(EventEnvelope.self, from: data))
    default: return .unknown
    }
  }

  /// Re-decode a dynamic payload into a concrete type.
  ///
  /// The envelope carries `ok`/`payload` as free-form JSON because its shape
  /// depends on the method, so the concrete decode happens at the call site.
  public static func convert<T: Decodable>(_ value: JSONValue, to _: T.Type) throws -> T {
    if T.self == JSONValue.self, let v = value as? T { return v }
    return try decoder.decode(T.self, from: try encoder.encode(value))
  }
}

/// `{}` — the params for every method that takes none.
public struct EmptyParams: Encodable, Sendable {
  public init() {}
}

/// A result we accept but never read.
public struct IgnoredResult: Decodable, Sendable {
  public init(from _: Decoder) throws {}
}
