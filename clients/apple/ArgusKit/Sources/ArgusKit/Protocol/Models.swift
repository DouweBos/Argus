import Foundation

/// Monitor-scoped mirrors of desktop data, ported from
/// `packages/remote-protocol/src/models.ts` — the authoritative schema.
///
/// Wire keys are snake_case except where the desktop's own camelCase leaked
/// through (`displayName`, `activeForm`, `argumentHint`, …), so every type
/// spells its `CodingKeys` out rather than relying on a blanket strategy.

// MARK: - Projects, sessions, agents

public struct RemoteProject: Codable, Hashable, Sendable, Identifiable {
  public var repoRoot: String
  public var name: String
  public var accent: String?
  /// The sidebar folder it's grouped in; nil at the top level, and on older computers.
  public var folderId: String?
  /// The badge colour the user picked; nil lets the hash of its path pick one.
  public var color: ArgusProtocol.ProjectColor?
  /// Whether its own host takes a colour, when a merged list says per project; nil defers to the list.
  public var projectLooks: Bool?
  /// The app icon or favicon the computer found for it, a base64 PNG at most
  /// 64px square; nil when it found none, and on older computers.
  public var iconPng: String?
  /// The Claude account its sessions run as when they pin none; nil follows the computer's active one.
  public var claudeAccountId: String?
  /// Its sessions send no notifications; nil on older computers, which can't mute.
  public var notificationsMuted: Bool?

  public var id: String { repoRoot }

  enum CodingKeys: String, CodingKey {
    case repoRoot = "repo_root"
    case name, accent, color
    case folderId = "folder_id"
    case projectLooks = "project_looks"
    case iconPng = "icon_png"
    case claudeAccountId = "claude_account_id"
    case notificationsMuted = "notifications_muted"
  }
}

/// A sidebar folder grouping projects, owned by the computer like its project list.
public struct RemoteProjectFolder: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var name: String
  /// Tints its icon; nil keeps the neutral look.
  public var color: ArgusProtocol.ProjectColor?
  /// Replaces the plain folder icon.
  public var icon: ArgusProtocol.ProjectFolderIcon?
  /// Whether its own host takes a colour and icon, when a merged list says per folder; nil defers to the list.
  public var projectLooks: Bool?
  /// The folder it sits in; nil at the top level, and from hosts without nesting.
  public var parentId: String?

  enum CodingKeys: String, CodingKey {
    case id, name, color, icon
    case projectLooks = "project_looks"
    case parentId = "parent_id"
  }

  public init(
    id: String, name: String, color: ArgusProtocol.ProjectColor? = nil, icon: ArgusProtocol.ProjectFolderIcon? = nil,
    parentId: String? = nil
  ) {
    self.id = id
    self.name = name
    self.color = color
    self.icon = icon
    self.parentId = parentId
  }
}

public enum RemoteSessionKind: String, Codable, Sendable {
  case assistant
  case automationHost = "automation_host"
  case projectRoot = "project_root"
  case scratchPad = "scratch_pad"
  case worktree
}

public enum RemoteSessionStatus: String, Codable, Sendable {
  case deleting, initializing, ready, error
}

/// Where a session's work stands. Done folds it away under Done.
public enum RemoteSessionWorkflowStatus: String, Codable, Sendable, CaseIterable {
  case todo
  case inProgress = "in_progress"
  case inReview = "in_review"
  case done

  public var title: String {
    switch self {
    case .todo: "To Do"
    case .inProgress: "In Progress"
    case .inReview: "In Review"
    case .done: "Done"
    }
  }
}

public struct RemoteSession: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var repoRoot: String
  public var kind: RemoteSessionKind
  public var branch: String
  public var displayName: String?
  /// The branch a merge lands on. Nil on older computers.
  public var baseBranch: String?
  /// The session this one is stacked on; its branch is `baseBranch`. Nil on older computers.
  public var parentSessionId: String?
  /// The session whose agent made this worktree for a subagent; it's listed under that one. Nil on older computers.
  public var spawnedBySessionId: String?
  /// Claude account the session is pinned to; nil follows the computer's
  /// active one.
  public var claudeAccountId: String?
  public var status: RemoteSessionStatus
  /// Why setup failed while `status` is `.error`. Nil on older computers.
  public var setupError: String?
  /// How far setup or removal has got. Nil before the first count, and on
  /// older computers.
  public var progress: RemoteSessionProgress?
  /// Which step of the last delete failed while `status` is `.error`; nil when
  /// setup failed, and on older computers.
  public var deleteFailed: RemoteDeleteFailure?
  /// Whether the computer can currently reach this session's files. Separate
  /// from `status` — the usual cause is an external drive unplugged from the
  /// computer, which the phone can only report, not fix. Absent on older
  /// computers, which is why it defaults to available.
  public var availability: RemoteSessionAvailability?
  /// The drive to reconnect, by name.
  public var unavailableVolume: String?
  /// When it was paused, in epoch milliseconds: its folder was removed and Resume checks the branch out again.
  /// Paused sessions are also `unavailable`. Nil on older computers.
  public var pausedAt: Double?
  /// A pause or resume under way, as sent; unknown values read as none. Nil on older computers.
  public var pauseTransitionValue: String?
  /// Why the last pause or resume failed. Nil on older computers.
  public var pauseError: String?
  /// The external drive holding the session, by name; nil on the boot volume.
  public var volume: String?
  /// The tracker issue the session was started from. Nil on older computers.
  public var linkedIssue: RemoteLinkedIssue?
  /// The Figma frames its work should match. Nil on older computers.
  public var designRefs: [RemoteDesignRef]?
  /// Made outside Argus, so the project's setup never ran in it. Nil on older computers.
  public var setupPending: Bool?
  /// The branch's GitHub pull request. Nil when it has none, and on older computers.
  public var pullRequest: RemoteSessionPullRequest?
  /// An agent is woken on the PR's CI results, conflicts and comments. Nil on older computers.
  public var pullRequestWatched: Bool?
  /// It sends no notifications; nil on older computers, which can't mute.
  public var notificationsMuted: Bool?
  /// Layers in the branch stack its checkout belongs to; nil or 0 when none, and on older computers.
  public var stackLayers: Int?
  /// Done (true) or another set status (false); nil follows the pull request. Read only by older computers'
  /// sessions, which send no `workflow_status`.
  public var settled: Bool?
  /// The workflow status as sent; unknown values read as none. Nil follows the pull request, and on older computers.
  public var workflowStatusValue: String?
  /// A one-line note on where it stands. Nil on older computers.
  public var statusNote: String?
  /// When it was archived, in epoch milliseconds: hidden from the lists until restored. Nil on older computers.
  public var archivedAt: Double?
  /// Hidden until then, in epoch milliseconds. Nil on older computers.
  public var snoozedUntil: Double?
  /// A turn finished while nobody had it open. Nil on older computers.
  public var unread: Bool?
  /// Its latest user or agent message, in epoch milliseconds. Nil without one, and on older computers.
  public var lastMessageAt: Double?
  /// Set while it is one slot of a compare run. Nil on older computers.
  public var compareGroup: RemoteCompareGroup?
  /// The project won't push this branch: it's the protected default branch. Nil on older computers.
  public var pushLocked: Bool?
  /// The base is protected, so this lands through a pull request, not a merge. Nil on older computers.
  public var mergeLocked: Bool?
  /// On a project root: where an agent started from its home works by default, `current` or `worktree`.
  /// Nil elsewhere and on older computers, which means `current`.
  public var newAgentWorkspace: ArgusProtocol.NewAgentWorkspace?
  /// The other repositories a cross-project session spans. Nil on a single-repo session and older computers.
  public var linkedRepos: [RemoteLinkedRepo]?
  /// On a linked repo's session: the cross-project session it belongs to.
  public var crossProjectOf: String?

  /// Its files can't be reached: paused, or on a drive that isn't connected.
  public var isUnavailable: Bool { availability == .unavailable }
  public var isPaused: Bool { pausedAt != nil }
  /// Unavailable because its external drive is disconnected, which only reconnecting it fixes.
  public var isDriveMissing: Bool { isUnavailable && !isPaused }
  public var pauseTransition: RemotePauseTransition? { pauseTransitionValue.flatMap(RemotePauseTransition.init) }
  /// Pause is offered for a worktree session of its own that isn't paused, unreachable or mid-transition.
  public var canPause: Bool { kind == .worktree && crossProjectOf == nil && !isUnavailable && pauseTransition == nil }
  /// One repository of another session's cross-project session: listed under that one, not on its own.
  public var isLinkedRepo: Bool { crossProjectOf != nil }
  /// Spans other repositories besides its own.
  public var isCrossProject: Bool { !(linkedRepos ?? []).isEmpty }
  public var isArchived: Bool { archivedAt != nil }
  /// Set by the user or an agent; an older computer's done or kept-active reads as Done or In progress.
  public var workflowStatus: RemoteSessionWorkflowStatus? {
    if let workflowStatusValue { return RemoteSessionWorkflowStatus(rawValue: workflowStatusValue) }
    return settled.map { $0 ? .done : .inProgress }
  }
  /// A scratch pad or automation run: its own folder, no project, no git.
  public var isOutsideProjects: Bool { kind == .scratchPad || kind == .automationHost || kind == .assistant }

  enum CodingKeys: String, CodingKey {
    case id
    case repoRoot = "repo_root"
    case kind, branch
    case displayName = "display_name"
    case baseBranch = "base_branch"
    case parentSessionId = "parent_session_id"
    case spawnedBySessionId = "spawned_by_session_id"
    case claudeAccountId = "claude_account_id"
    case status, progress, availability
    case setupError = "setup_error"
    case deleteFailed = "delete_failed"
    case unavailableVolume = "unavailable_volume"
    case pausedAt = "paused_at"
    case pauseTransitionValue = "pause_transition"
    case pauseError = "pause_error"
    case volume
    case linkedIssue = "linked_issue"
    case designRefs = "design_refs"
    case setupPending = "setup_pending"
    case pullRequest = "pull_request"
    case pullRequestWatched = "pull_request_watched"
    case notificationsMuted = "notifications_muted"
    case stackLayers = "stack_layers"
    case settled
    case workflowStatusValue = "workflow_status"
    case statusNote = "status_note"
    case archivedAt = "archived_at"
    case snoozedUntil = "snoozed_until"
    case unread
    case lastMessageAt = "last_message_at"
    case compareGroup = "compare_group"
    case pushLocked = "push_locked"
    case mergeLocked = "merge_locked"
    case newAgentWorkspace = "new_agent_workspace"
    case linkedRepos = "linked_repos"
    case crossProjectOf = "cross_project_of"
  }
}

/// A repository a cross-project session spans besides its own, held by a session of its own.
public struct RemoteLinkedRepo: Codable, Hashable, Sendable {
  public var sessionId: String
  public var repoRoot: String
  public var branch: String

  public init(sessionId: String, repoRoot: String, branch: String) {
    self.sessionId = sessionId
    self.repoRoot = repoRoot
    self.branch = branch
  }

  enum CodingKeys: String, CodingKey {
    case branch
    case sessionId = "session_id"
    case repoRoot = "repo_root"
  }
}

/// One slot of a compare run: the same prompt started on several runners or models.
public struct RemoteCompareGroup: Codable, Hashable, Sendable {
  public var id: String
  /// 0-based, in the order the slots were picked.
  public var slot: Int
  public var runnerId: String?
  public var model: String?
  public var effort: String?

  public init(id: String, slot: Int, runnerId: String? = nil, model: String? = nil, effort: String? = nil) {
    self.id = id
    self.slot = slot
    self.runnerId = runnerId
    self.model = model
    self.effort = effort
  }

  enum CodingKeys: String, CodingKey {
    case id, slot, model, effort
    case runnerId = "runner_id"
  }
}

/// The newest GitHub pull request whose head is a session's branch.
public struct RemoteSessionPullRequest: Codable, Hashable, Sendable {
  public enum State: String, Codable, Sendable {
    case open, draft, merged, closed
  }

  public var number: Int
  public var state: State
  public var url: String

  /// Still awaiting review or merge on GitHub.
  public var isOpen: Bool { state == .open || state == .draft }

  public init(number: Int, state: State, url: String) {
    self.number = number
    self.state = state
    self.url = url
  }
}

/// The Linear or GitHub issue a session works on.
public struct RemoteLinkedIssue: Codable, Hashable, Sendable {
  /// `linear` or `github`; absent from older computers, which only had Linear.
  public var source: String?
  /// `ENG-123`, or `#42` on GitHub.
  public var identifier: String
  public var title: String
  public var url: String

  public var isGithub: Bool { source == "github" }

  public init(source: String? = nil, identifier: String, title: String, url: String) {
    self.source = source
    self.identifier = identifier
    self.title = title
    self.url = url
  }
}

/// A Figma frame a session's work should match.
public struct RemoteDesignRef: Codable, Hashable, Sendable {
  public var url: String
  public var name: String
  /// The file version it was attached at, to tell when the design moved on.
  public var version: String?

  public init(url: String, name: String, version: String? = nil) {
    self.url = url
    self.name = name
    self.version = version
  }
}

/// The step a session's delete stopped at.
public enum RemoteDeleteFailure: String, Codable, Sendable {
  /// The project's teardown commands; the worktree is still intact.
  case teardown
  /// Removing the worktree itself.
  case remove
}

public struct RemoteSessionProgress: Codable, Hashable, Sendable {
  public var current: Double
  public var total: Double
  /// `teardown` while the project's teardown commands run. A string so a
  /// newer computer's phase doesn't fail the whole session list.
  public var phase: String?
  /// The running step's latest output line.
  public var detail: String?

  public var isTeardown: Bool { phase == "teardown" }

  /// 0...1, or nil when there is nothing to measure against.
  public var fraction: Double? {
    total > 0 ? min(max(current / total, 0), 1) : nil
  }
}

public enum RemoteSessionAvailability: String, Codable, Sendable {
  case available, unavailable
}

/// A pause or resume the computer is running in the background.
public enum RemotePauseTransition: String, Codable, Sendable {
  case pausing, resuming
}

public enum RemoteAgentState: String, Codable, Sendable {
  case error, idle, running, stopped
  case requiresAction = "requires_action"
}

/// What an agent is blocked on the user for, derived host-side so a client can
/// flag it without holding the transcript.
public enum RemoteAwaiting: String, Codable, Sendable {
  case permission, question, plan
}

public struct RemoteAgentStatus: Codable, Hashable, Sendable, Identifiable {
  public var agentId: String
  public var sessionId: String
  public var sessionLabel: String?
  public var projectName: String?
  public var title: String?
  public var status: RemoteAgentState
  public var model: String?
  /// Context window the CLI last reported, in tokens.
  public var contextWindow: Int?
  public var permissionMode: String?
  public var parentAgentId: String?
  public var createdAt: Double?
  public var lastActivityAt: Double?
  public var awaiting: RemoteAwaiting?
  /// Unix ms a "continue" is scheduled for once a spent usage limit resets.
  public var limitResumeAt: Double?
  /// The last turn ended on a spent usage limit and none has got through since.
  public var limitStalled: Bool?
  /// Effort last set on the agent; nil on the model's default or from older hosts.
  public var effort: String?
  /// What a resume picks up, once the runner has reported a session; nil from older hosts.
  public var runnerSessionId: String?
  public var runnerId: String?
  /// The host resumes it on its next start; nil from older hosts.
  public var pinned: Bool?
  /// Idle with its process let go to free memory; the next message resumes it. Nil from older hosts.
  public var paused: Bool?
  /// Claude account its process runs as, which may not be the computer's current default; nil from older hosts.
  public var accountId: String?
  /// Why it stopped on its own; nil while it runs, after a user stop, and from older hosts.
  public var stopReason: RemoteAgentStopReason?

  public var id: String { agentId }
  public var isPinned: Bool { pinned == true }
  public var isPaused: Bool { paused == true }

  enum CodingKeys: String, CodingKey {
    case agentId = "agent_id"
    case sessionId = "session_id"
    case sessionLabel = "session_label"
    case projectName = "project_name"
    case title, status, model
    case contextWindow = "context_window"
    case permissionMode = "permission_mode"
    case parentAgentId = "parent_agent_id"
    case createdAt = "created_at"
    case lastActivityAt = "last_activity_at"
    case awaiting
    case limitResumeAt = "limit_resume_at"
    case limitStalled = "limit_stalled"
    case effort
    case runnerSessionId = "runner_session_id"
    case runnerId = "runner_id"
    case pinned, paused
    case accountId = "account_id"
    case stopReason = "stop_reason"
  }
}

/// Why an agent stopped on its own. A reason a newer host adds reads as `unknown`.
public enum RemoteAgentStopReason: String, Codable, Hashable, Sendable {
  case diskFull = "disk_full"
  case usageLimit = "usage_limit"
  case auth, killed, crashed, exited
  case unknown

  public init(from decoder: Decoder) throws {
    self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
  }
}

/// A finished conversation from the project's saved chat history. Addressed by
/// `historyId` rather than an agent id — the agent process is long gone.
public struct RemoteStoppedAgent: Codable, Hashable, Sendable, Identifiable {
  public var historyId: String
  /// The agent that ran it; nil on older records.
  public var agentId: String?
  public var runnerSessionId: String
  public var title: String
  public var branch: String
  /// The Argus session it ran in, which outlives branch renames; nil on older records and imports.
  public var sessionId: String?
  public var description: String?
  public var model: String?
  public var messageCount: Int
  public var startedAt: Double
  public var endedAt: Double
  /// Another app the chat was read in from (`claude_code`); nil when it ran here.
  public var importedFrom: String?
  /// The runner it ran on, so a resume picks the same one. Nil from older hosts.
  public var runnerId: String?
  /// The mode and effort it last ran with, so a resume keeps them. Nil on older records.
  public var permissionMode: String?
  public var effort: String?
  /// The host resumes it on its next start; nil from older hosts.
  public var pinned: Bool?

  public var id: String { historyId }
  public var isImported: Bool { importedFrom != nil }
  public var isPinned: Bool { pinned == true }

  /// By session id too, since a chat keeps the branch it was saved on when the session's branch changes (a stack checked out in one worktree).
  public func belongs(toSession id: String, branch: String) -> Bool {
    sessionId == id || self.branch == branch
  }

  enum CodingKeys: String, CodingKey {
    case historyId = "history_id"
    case agentId = "agent_id"
    case runnerSessionId = "runner_session_id"
    case title, branch, description, model
    case sessionId = "session_id"
    case messageCount = "message_count"
    case startedAt = "started_at"
    case endedAt = "ended_at"
    case importedFrom = "imported_from"
    case runnerId = "runner_id"
    case permissionMode = "permission_mode"
    case effort
    case pinned
  }
}

// MARK: - Transcript

public struct RemoteImageAttachment: Codable, Hashable, Sendable {
  /// Base64, with no data-URL prefix.
  public var data: String
  public var mediaType: String

  public init(data: String, mediaType: String) {
    self.data = data
    self.mediaType = mediaType
  }

  enum CodingKeys: String, CodingKey {
    case data
    case mediaType = "media_type"
  }
}

/// A transcript image. `sha256` and the size come from hosts that store chat
/// images by hash and only for clients that declared `image_refs`; the bytes
/// are fetched on demand.
public struct RemoteImageRef: Codable, Hashable, Sendable {
  public var imageId: String
  public var mediaType: String
  public var sha256: String?
  public var bytes: Int?
  public var width: Int?
  public var height: Int?

  public init(
    imageId: String, mediaType: String, sha256: String? = nil, bytes: Int? = nil,
    width: Int? = nil, height: Int? = nil
  ) {
    self.imageId = imageId
    self.mediaType = mediaType
    self.sha256 = sha256
    self.bytes = bytes
    self.width = width
    self.height = height
  }

  enum CodingKeys: String, CodingKey {
    case imageId = "image_id"
    case mediaType = "media_type"
    case sha256, bytes, width, height
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    imageId = try c.decode(String.self, forKey: .imageId)
    mediaType = try c.decode(String.self, forKey: .mediaType)
    // Lenient: a malformed optional field costs the shortcut, not the transcript.
    sha256 = try? c.decodeIfPresent(String.self, forKey: .sha256)
    bytes = try? c.decodeIfPresent(Int.self, forKey: .bytes)
    width = try? c.decodeIfPresent(Int.self, forKey: .width)
    height = try? c.decodeIfPresent(Int.self, forKey: .height)
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(imageId, forKey: .imageId)
    try c.encode(mediaType, forKey: .mediaType)
    try c.encodeIfPresent(sha256, forKey: .sha256)
    try c.encodeIfPresent(bytes, forKey: .bytes)
    try c.encodeIfPresent(width, forKey: .width)
    try c.encodeIfPresent(height, forKey: .height)
  }
}

public enum RemoteToolResultBlock: Codable, Hashable, Sendable {
  case text(String)
  case image(RemoteImageRef)

  enum CodingKeys: String, CodingKey {
    case type, text
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    switch try c.decode(String.self, forKey: .type) {
    case "text":
      self = .text(try c.decode(String.self, forKey: .text))
    case "image":
      self = .image(try RemoteImageRef(from: decoder))
    case let other:
      throw DecodingError.dataCorruptedError(
        forKey: .type, in: c, debugDescription: "unknown result block \(other)")
    }
  }

  public func encode(to encoder: Encoder) throws {
    switch self {
    case .text(let t):
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode("text", forKey: .type)
      try c.encode(t, forKey: .text)
    case .image(let ref):
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode("image", forKey: .type)
      try ref.encode(to: encoder)
    }
  }
}

public enum RemoteToolStatus: String, Codable, Sendable {
  case done, error, pending, running
}

/// Sub-agent output nested under a Task/Agent tool call.
public indirect enum RemoteToolCallChild: Codable, Hashable, Sendable {
  case text(String)
  case toolUse(RemoteToolCall)

  enum CodingKeys: String, CodingKey {
    case kind, text
    case toolCall = "tool_call"
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    switch try c.decode(String.self, forKey: .kind) {
    case "text":
      self = .text(try c.decode(String.self, forKey: .text))
    case "tool_use":
      self = .toolUse(try c.decode(RemoteToolCall.self, forKey: .toolCall))
    case let other:
      throw DecodingError.dataCorruptedError(
        forKey: .kind, in: c, debugDescription: "unknown child \(other)")
    }
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    switch self {
    case .text(let t):
      try c.encode("text", forKey: .kind)
      try c.encode(t, forKey: .text)
    case .toolUse(let call):
      try c.encode("tool_use", forKey: .kind)
      try c.encode(call, forKey: .toolCall)
    }
  }
}

/// How a call launched with `run_in_background` is getting on. Its tool_result
/// only says it started; the CLI's task notification settles it.
public struct RemoteBackgroundTask: Codable, Hashable, Sendable {
  public enum Status: String, Codable, Sendable {
    case completed, failed, running, stopped
  }

  public var status: Status
  /// Epoch milliseconds.
  public var startedAt: Double
  public var durationMs: Double?

  public init(status: Status, startedAt: Double, durationMs: Double? = nil) {
    self.status = status
    self.startedAt = startedAt
    self.durationMs = durationMs
  }

  enum CodingKeys: String, CodingKey {
    case status
    case startedAt = "started_at"
    case durationMs = "duration_ms"
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    // A status a newer host invents still settles the task.
    status = Status(rawValue: try c.decode(String.self, forKey: .status)) ?? .stopped
    startedAt = try c.decode(Double.self, forKey: .startedAt)
    durationMs = try c.decodeIfPresent(Double.self, forKey: .durationMs)
  }
}

public struct RemoteToolCall: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var name: String
  public var input: [String: JSONValue]
  public var resultBlocks: [RemoteToolResultBlock]
  public var children: [RemoteToolCallChild]?
  public var pendingPermission: Bool?
  public var isError: Bool?
  public var status: RemoteToolStatus
  public var background: RemoteBackgroundTask? = nil
  /// A prompt that lapsed unanswered; it can no longer be answered.
  public var expired: Bool? = nil

  enum CodingKeys: String, CodingKey {
    case id, name, input, children, status, background, expired
    case resultBlocks = "result_blocks"
    case pendingPermission = "pending_permission"
    case isError = "is_error"
  }
}

extension RemoteToolCall {
  /// The call a forwarded prompt stands for, when its message isn't loaded.
  public init(prompt: RemotePermissionRequest) {
    self.init(
      id: prompt.toolUseId, name: prompt.toolName, input: prompt.toolInput, resultBlocks: [],
      children: nil, pendingPermission: true, isError: nil, status: .pending)
  }
}

public struct RemoteMessageSource: Codable, Hashable, Sendable {
  public var kind: String
  public var tool: String
  public var parentAgentId: String?
  public var parentLabel: String?

  public init(kind: String, tool: String, parentAgentId: String? = nil, parentLabel: String? = nil) {
    self.kind = kind
    self.tool = tool
    self.parentAgentId = parentAgentId
    self.parentLabel = parentLabel
  }

  enum CodingKeys: String, CodingKey {
    case kind, tool
    case parentAgentId = "parent_agent_id"
    case parentLabel = "parent_label"
  }
}

extension RemoteMessageSource {
  /// The badge over a message another agent or Argus sent; spec/components/agent-message.md.
  public var badgeLabel: String {
    if tool == "parent_callback" { return "Argus · Child agents" }
    return parentLabel.map { "\($0) → \(tool)" } ?? "MCP · \(tool)"
  }
}

public struct RemoteTokenUsage: Codable, Hashable, Sendable {
  public var inputTokens: Int
  public var outputTokens: Int
  public var cacheReadInputTokens: Int?
  public var cacheCreationInputTokens: Int?

  enum CodingKeys: String, CodingKey {
    case inputTokens = "input_tokens"
    case outputTokens = "output_tokens"
    case cacheReadInputTokens = "cache_read_input_tokens"
    case cacheCreationInputTokens = "cache_creation_input_tokens"
  }
}

public enum RemoteMessageRole: String, Codable, Sendable {
  case assistant, system, user
}

/// The divider where a chat moved from one runner to another.
public struct RemoteMessageHandoff: Codable, Hashable, Sendable {
  public var fromAgentId: String
  public var fromRunner: String
  public var toRunner: String

  public init(fromAgentId: String, fromRunner: String, toRunner: String) {
    self.fromAgentId = fromAgentId
    self.fromRunner = fromRunner
    self.toRunner = toRunner
  }

  enum CodingKeys: String, CodingKey {
    case fromAgentId = "from_agent_id"
    case fromRunner = "from_runner"
    case toRunner = "to_runner"
  }
}

/// The finished duty run a teammate was handed; shown as a divider, not a bubble.
public struct RemoteMessageDutyRun: Codable, Hashable, Sendable {
  public var automationId: String
  public var automationName: String
  public var runId: String
  /// `succeeded` or `failed`.
  public var status: String

  public init(automationId: String, automationName: String, runId: String, status: String) {
    self.automationId = automationId
    self.automationName = automationName
    self.runId = runId
    self.status = status
  }

  public var failed: Bool { status == "failed" }

  enum CodingKeys: String, CodingKey {
    case status
    case automationId = "automation_id"
    case automationName = "automation_name"
    case runId = "run_id"
  }
}

/// Why the agent took a turn nobody sent it; shown as a divider where that turn began.
public struct RemoteMessageWake: Codable, Hashable, Sendable {
  /// `agent`, `command`, `task`, `scheduled`, `message` or `other`.
  public var reason: String

  public init(reason: String) {
    self.reason = reason
  }
}

/// A muted note from the host or an embedder ("Continuing at 14:00"); drawn
/// like a divider, never as the agent's reply. Its text is `textBlocks[0]`.
public struct RemoteMessageNote: Codable, Hashable, Sendable {
  public struct Kind: RawRepresentable, Codable, Hashable, Sendable {
    public var rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public init(from decoder: Decoder) throws {
      rawValue = try decoder.singleValueContainer().decode(String.self)
    }
    public func encode(to encoder: Encoder) throws {
      var c = encoder.singleValueContainer()
      try c.encode(rawValue)
    }

    public static let limit = Kind(rawValue: "limit")
    public static let account = Kind(rawValue: "account")
    public static let info = Kind(rawValue: "info")
  }

  public var kind: Kind
  /// A screen the note opens when clicked or tapped, such as `/teammates/:id`.
  public var route: String?

  public init(kind: Kind, route: String? = nil) {
    self.kind = kind
    self.route = route
  }
}

/// The earlier message a user message replies to, as the composer quoted it.
public struct RemoteMessageQuote: Codable, Hashable, Sendable {
  public var messageId: String
  public var role: RemoteMessageRole
  /// The quoted words: the whole message or the part the user picked.
  public var text: String

  public init(messageId: String, role: RemoteMessageRole, text: String) {
    self.messageId = messageId
    self.role = role
    self.text = text
  }

  enum CodingKeys: String, CodingKey {
    case role, text
    case messageId = "message_id"
  }
}

/// The divider where the chat's runner, model or effort changed between turns. Runners are
/// display names, models ids and efforts levels, all raw; a nil `from`/`to` is the default.
public struct RemoteMessageChange: Codable, Hashable, Sendable {
  public struct Step: Codable, Hashable, Sendable {
    public var from: String?
    public var to: String?

    public init(from: String?, to: String?) {
      self.from = from
      self.to = to
    }
  }

  public var runner: Step?
  public var model: Step?
  public var effort: Step?

  public init(runner: Step? = nil, model: Step? = nil, effort: Step? = nil) {
    self.runner = runner
    self.model = model
    self.effort = effort
  }
}

/// A message that was one of the runner's own slash commands (`/compact keep the plan`).
public struct RemoteMessageCommand: Codable, Hashable, Sendable {
  public var name: String
  /// Whatever followed the command's name.
  public var args: String?

  public init(name: String, args: String? = nil) {
    self.name = name
    self.args = args
  }
}

/// A teammate thread drawn in its conversation as the message that started it.
/// Built by the client, never on the wire.
public struct RemoteMessageThreadAnchor: Hashable, Sendable {
  public var threadId: String
  public var surface: ArgusProtocol.TeammateThreadSurface
  public var replyCount: Int
  public var lastReplyAt: Double?
  public var unread: Bool
  /// Its replies are open beside the conversation.
  public var open: Bool

  public init(
    threadId: String, surface: ArgusProtocol.TeammateThreadSurface, replyCount: Int, lastReplyAt: Double? = nil,
    unread: Bool = false, open: Bool = false
  ) {
    self.threadId = threadId
    self.surface = surface
    self.replyCount = replyCount
    self.lastReplyAt = lastReplyAt
    self.unread = unread
    self.open = open
  }
}

/// A reply a teammate posted into a Slack thread, drawn in that thread's chat.
/// Built by the client, never on the wire.
public struct RemoteMessageSlackPost: Hashable, Sendable {
  public var threadId: String
  /// Slack's id for the message, which edits and deletes name.
  public var ts: String
  public var editedAt: Double?
  /// Open in its editor, or showing a refusal: part of the row's identity so a table re-measures it.
  public var editing: Bool
  public var error: String?

  public init(threadId: String, ts: String, editedAt: Double? = nil, editing: Bool = false, error: String? = nil) {
    self.threadId = threadId
    self.ts = ts
    self.editedAt = editedAt
    self.editing = editing
    self.error = error
  }
}

/// A teammate a user message named by its `@handle`, as it was when the message was sent.
public struct RemoteMessageMention: Codable, Hashable, Sendable {
  public var handle: String
  public var teammateId: String

  public init(handle: String, teammateId: String) {
    self.handle = handle
    self.teammateId = teammateId
  }

  enum CodingKeys: String, CodingKey {
    case handle
    case teammateId = "teammate_id"
  }
}

public struct RemoteMessage: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var role: RemoteMessageRole
  public var textBlocks: [String]
  public var toolCalls: [RemoteToolCall]
  public var images: [RemoteImageRef]?
  public var source: RemoteMessageSource?
  public var handoff: RemoteMessageHandoff?
  public var dutyRun: RemoteMessageDutyRun?
  public var author: String?
  /// The Slack message or Linear comment a user message came from.
  public var authorUrl: String?
  public var command: RemoteMessageCommand?
  public var isError: Bool?
  public var timestamp: Double?
  public var usage: RemoteTokenUsage?
  public var wake: RemoteMessageWake?
  public var note: RemoteMessageNote?
  /// The earlier message this user message replies to.
  public var quote: RemoteMessageQuote?
  /// Set on the divider where the runner, model or effort changed.
  public var change: RemoteMessageChange?
  /// The teammates a user message's `@handle`s named when it was sent.
  public var teammates: [RemoteMessageMention]?
  /// Set only on the client's stand-in for a teammate thread; not coded.
  public var threadAnchor: RemoteMessageThreadAnchor? = nil
  /// Set only on the client's stand-in for a teammate's Slack reply; not coded.
  public var slackPost: RemoteMessageSlackPost? = nil

  public init(
    id: String,
    role: RemoteMessageRole,
    textBlocks: [String],
    toolCalls: [RemoteToolCall] = [],
    images: [RemoteImageRef]? = nil,
    source: RemoteMessageSource? = nil,
    handoff: RemoteMessageHandoff? = nil,
    dutyRun: RemoteMessageDutyRun? = nil,
    author: String? = nil,
    authorUrl: String? = nil,
    command: RemoteMessageCommand? = nil,
    isError: Bool? = nil,
    timestamp: Double? = nil,
    usage: RemoteTokenUsage? = nil,
    wake: RemoteMessageWake? = nil,
    note: RemoteMessageNote? = nil,
    quote: RemoteMessageQuote? = nil,
    change: RemoteMessageChange? = nil,
    teammates: [RemoteMessageMention]? = nil,
    threadAnchor: RemoteMessageThreadAnchor? = nil,
    slackPost: RemoteMessageSlackPost? = nil
  ) {
    self.id = id
    self.role = role
    self.textBlocks = textBlocks
    self.toolCalls = toolCalls
    self.images = images
    self.source = source
    self.handoff = handoff
    self.dutyRun = dutyRun
    self.author = author
    self.authorUrl = authorUrl
    self.command = command
    self.isError = isError
    self.timestamp = timestamp
    self.usage = usage
    self.wake = wake
    self.note = note
    self.quote = quote
    self.change = change
    self.teammates = teammates
    self.threadAnchor = threadAnchor
    self.slackPost = slackPost
  }

  enum CodingKeys: String, CodingKey {
    case id, role, images, source, handoff, author, command, timestamp, usage, wake, note, quote, change, teammates
    case textBlocks = "text_blocks"
    case toolCalls = "tool_calls"
    case isError = "is_error"
    case dutyRun = "duty_run"
    case authorUrl = "author_url"
  }
}

public enum RemoteTaskStatus: String, Codable, Sendable {
  case completed
  case inProgress = "in_progress"
  case pending
}

public struct RemoteTask: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var subject: String
  public var status: RemoteTaskStatus
  public var description: String?
  /// Wire key is camelCase — the desktop's own naming leaked into the mirror.
  public var activeForm: String?
  public var owner: String?
  public var blocks: [String]?
  public var blockedBy: [String]?
}

public struct RemoteTodo: Codable, Hashable, Sendable {
  public var content: String
  public var status: RemoteTaskStatus
  public var activeForm: String?
}

/// A message waiting for a busy agent's turn to end. The queue lives on the
/// computer, so it survives reinstalling the app and is shared with the desktop.
public struct RemoteQueuedMessage: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var text: String
  public var displayText: String?
  public var author: String?
  public var authorUrl: String?
  public var images: [RemoteImageAttachment]?
  public var queuedAt: Double

  public init(
    id: String, text: String, displayText: String? = nil, author: String? = nil,
    authorUrl: String? = nil, images: [RemoteImageAttachment]? = nil, queuedAt: Double
  ) {
    self.id = id
    self.text = text
    self.displayText = displayText
    self.author = author
    self.authorUrl = authorUrl
    self.images = images
    self.queuedAt = queuedAt
  }

  enum CodingKeys: String, CodingKey {
    case id, text, author, images
    case displayText = "display_text"
    case queuedAt = "queued_at"
    case authorUrl = "author_url"
  }
}

public struct RemoteTranscript: Codable, Sendable {
  public init(
    messages: [RemoteMessage], nextAfter: Double?, prevBefore: Double?, total: Int?,
    tasks: [RemoteTask]?, todos: [RemoteTodo]?, model: String?, pendingToolName: String?,
    epoch: String? = nil, revision: Int? = nil, followUps: [String]? = nil
  ) {
    self.followUps = followUps
    self.epoch = epoch
    self.revision = revision
    self.messages = messages
    self.nextAfter = nextAfter
    self.prevBefore = prevBefore
    self.total = total
    self.tasks = tasks
    self.todos = todos
    self.model = model
    self.pendingToolName = pendingToolName
  }

  public var messages: [RemoteMessage]
  public var nextAfter: Double?
  public var prevBefore: Double?
  public var total: Int?
  public var tasks: [RemoteTask]?
  public var todos: [RemoteTodo]?
  /// Replies suggested once the last turn ended; nil from an older host.
  public var followUps: [String]?
  public var model: String?
  public var pendingToolName: String?
  /// Where the page sits among `agent.transcript` deltas; nil from a host that sends none.
  public var epoch: String?
  public var revision: Int?

  enum CodingKeys: String, CodingKey {
    case messages, total, tasks, todos, model, epoch, revision
    case nextAfter = "next_after"
    case prevBefore = "prev_before"
    case pendingToolName = "pending_tool_name"
    case followUps = "follow_ups"
  }
}

public struct RemoteImageData: Codable, Sendable {
  public var data: String
  public var mediaType: String

  public init(data: String, mediaType: String) {
    self.data = data
    self.mediaType = mediaType
  }

  enum CodingKeys: String, CodingKey {
    case data
    case mediaType = "media_type"
  }

  /// The form the UI caches and renders.
  public var dataURI: String { "data:\(mediaType);base64,\(data)" }
}

// MARK: - Permissions

public struct RemotePermissionRequest: Codable, Hashable, Sendable {
  public var agentId: String
  public var toolUseId: String
  public var toolName: String
  public var toolInput: [String: JSONValue]

  enum CodingKeys: String, CodingKey {
    case agentId = "agent_id"
    case toolUseId = "tool_use_id"
    case toolName = "tool_name"
    case toolInput = "tool_input"
  }
}

public struct RemotePermissionCancel: Codable, Hashable, Sendable {
  public var agentId: String
  public var toolUseId: String

  enum CodingKeys: String, CodingKey {
    case agentId = "agent_id"
    case toolUseId = "tool_use_id"
  }
}

// MARK: - Devices

public enum RemotePlatform: String, Codable, Sendable {
  case ios, android
}

public struct RemoteDevice: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var platform: RemotePlatform
  public var name: String
  public var runtime: String?
  public var booted: Bool
  /// TV form factor (Apple TV / Android TV) — driven by the dpad, not touch.
  public var isTv: Bool
  public var capturing: Bool
  public var width: Int?
  public var height: Int?
  /// The other Mac it runs on, reached over SSH; nil when it's on the computer.
  public var deviceHostLabel: String?
  /// An Android phone reached over Wi-Fi (wireless debugging); absent otherwise.
  public var wireless: Bool?
  /// An Android emulator's AVD, which outlives the id change a boot brings.
  public var avdName: String?
  /// A boot asked for from a paired client is still under way.
  public var booting: Bool?
  /// Why the last boot asked for from a paired client failed.
  public var bootError: String?
  /// An agent is using it, so shutting it down needs confirming.
  public var heldByAgent: Bool?

  public init(
    id: String, platform: RemotePlatform, name: String, runtime: String? = nil, booted: Bool,
    isTv: Bool = false, capturing: Bool = false, deviceHostLabel: String? = nil, avdName: String? = nil,
    booting: Bool? = nil, bootError: String? = nil, heldByAgent: Bool? = nil, wireless: Bool? = nil
  ) {
    self.id = id
    self.platform = platform
    self.name = name
    self.runtime = runtime
    self.booted = booted
    self.isTv = isTv
    self.capturing = capturing
    self.deviceHostLabel = deviceHostLabel
    self.avdName = avdName
    self.booting = booting
    self.bootError = bootError
    self.heldByAgent = heldByAgent
    self.wireless = wireless
  }

  /// What names it across a boot: the AVD for an emulator, else its id.
  public var bootKey: String { avdName ?? id }
  /// An EAS Simulator session, which starts and ends through its device host.
  public var isEas: Bool { id.hasPrefix("eas:") }

  enum CodingKeys: String, CodingKey {
    case id, platform, name, runtime, booted, capturing, width, height, booting, wireless
    case isTv = "is_tv"
    case deviceHostLabel = "device_host_label"
    case avdName = "avd_name"
    case bootError = "boot_error"
    case heldByAgent = "held_by_agent"
  }
}

/// Another Mac the computer streams simulators from over SSH, or an EAS
/// Simulator host whose devices are billed cloud sessions.
public struct RemoteDeviceHost: Codable, Hashable, Sendable, Identifiable {
  public enum Status: String, Codable, Sendable {
    case connected, unknown, unreachable
  }

  public var id: String
  public var label: String
  public var status: Status
  /// "ssh" or "eas"; absent from computers that predate EAS hosts.
  public var kind: String?
  /// EAS only: sessions running or starting, and the host's limit.
  public var runningSessions: Int?
  public var maxSessions: Int?

  public var isEas: Bool { kind == "eas" }

  public init(
    id: String, label: String, status: Status, kind: String? = nil, runningSessions: Int? = nil,
    maxSessions: Int? = nil
  ) {
    self.id = id
    self.label = label
    self.status = status
    self.kind = kind
    self.runningSessions = runningSessions
    self.maxSessions = maxSessions
  }

  enum CodingKeys: String, CodingKey {
    case id, label, status, kind
    case runningSessions = "running_sessions"
    case maxSessions = "max_sessions"
  }
}

/// Who is driving a device. The paired phone or Mac holding it, not the
/// simulator being held.
public struct RemoteDeviceClaim: Codable, Hashable, Sendable {
  public var connectionId: String
  public var deviceId: String
  public var label: String

  enum CodingKeys: String, CodingKey {
    case connectionId = "connection_id"
    case deviceId = "device_id"
    case label
  }
}

/// A claim as the host publishes it: who holds the device, and who has been
/// tapping at a picture that isn't answering them.
public struct RemoteDeviceClaimState: Codable, Hashable, Sendable {
  public var deviceId: String
  public var holder: RemoteDeviceClaim?
  public var waiting: [RemoteDeviceClaim]

  public init(deviceId: String, holder: RemoteDeviceClaim?, waiting: [RemoteDeviceClaim] = []) {
    self.deviceId = deviceId
    self.holder = holder
    self.waiting = waiting
  }

  enum CodingKeys: String, CodingKey {
    case deviceId = "device_id"
    case holder, waiting
  }
}

/// Named hinge poses, matching conductor's vocabulary.
public enum RemoteFoldPose: String, Codable, Sendable {
  case book, closed, open, partial
}

public enum RemoteDeviceOrientation: String, Codable, Sendable, CaseIterable {
  case portrait
  case landscapeLeft
  case landscapeRight
  case portraitUpsideDown

  /// The order the rotate button walks, matching the desktop's.
  public var next: RemoteDeviceOrientation {
    switch self {
    case .portrait: .landscapeLeft
    case .landscapeLeft: .portraitUpsideDown
    case .portraitUpsideDown: .landscapeRight
    case .landscapeRight: .portrait
    }
  }
}

public struct RemoteFoldState: Codable, Hashable, Sendable {
  /// Hinge angle in degrees: 0 is shut, 180 is flat open.
  public var angle: Double
  public var pose: RemoteFoldPose
}

public struct RemoteDisplayInfo: Codable, Hashable, Sendable {
  public var width: Int
  public var height: Int
  /// Clockwise degrees the client must rotate the stream by to sit upright.
  public var rotation: Int
  public var screenId: Int

  enum CodingKeys: String, CodingKey {
    case width, height, rotation
    case screenId = "screen_id"
  }
}

/// How the device is being held. The framebuffer is panel-native, so a rotated
/// device arrives sideways and a folded Duo lights a different panel.
public struct RemoteDeviceState: Codable, Hashable, Sendable {
  public var deviceId: String
  public var fold: RemoteFoldState?
  public var orientation: RemoteDeviceOrientation
  public var display: RemoteDisplayInfo?
  /// Why taps, buttons and keys can't reach it though the video streams:
  /// `device_hub` while Xcode's DeviceHub holds it. Nil when nothing does.
  public var inputBlocked: String?

  /// DeviceHub claimed it: input is dropped until DeviceHub quits and the simulator restarts.
  public var isHeldByDeviceHub: Bool { inputBlocked == "device_hub" }

  enum CodingKeys: String, CodingKey {
    case fold, orientation, display
    case deviceId = "device_id"
    case inputBlocked = "input_blocked"
  }
}

// MARK: - Agent capabilities

public struct RemoteModelInfo: Codable, Hashable, Sendable, Identifiable {
  public var value: String
  public var displayName: String
  public var description: String
  public var supportsEffort: Bool?
  public var supportedEffortLevels: [String]?
  public var supportsFastMode: Bool?
  /// The model id an alias (`opus`, `default`) currently runs; nil from older computers.
  public var resolvedModel: String?

  public var id: String { value }

  /// A model only named, as a custom runner declares it: no effort, no fast mode.
  public init(value: String, displayName: String, description: String = "") {
    self.value = value
    self.displayName = displayName
    self.description = description
  }
}

public struct RemoteSlashCommand: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var description: String
  public var argumentHint: String

  public var id: String { name }
}

public struct RemoteSubagentType: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var description: String
  public var model: String?

  public var id: String { name }
}

public struct RemoteAgentCapabilities: Codable, Hashable, Sendable {
  public var models: [RemoteModelInfo]
  public var commands: [RemoteSlashCommand]
  public var agents: [RemoteSubagentType]

  public static let empty = RemoteAgentCapabilities(models: [], commands: [], agents: [])
}

/// Only these four reach the wire — `trusted` (bypassPermissions) is excluded
/// at the schema level on the host and re-checked there, so offering it here
/// would only produce a refusal.
public enum RemotePermissionMode: String, Codable, Sendable, CaseIterable {
  case auto, ask, plan, review

  public var label: String {
    switch self {
    case .auto: "Auto"
    case .ask: "Ask"
    case .plan: "Plan"
    case .review: "Review"
    }
  }
}

public struct RemoteMentionEntry: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var isDir: Bool

  public var id: String { name }

  enum CodingKeys: String, CodingKey {
    case name
    case isDir = "is_dir"
  }
}

public struct RemoteMentionPathResult: Codable, Sendable {
  public var entries: [RemoteMentionEntry]
  public var resolvedPath: String

  enum CodingKeys: String, CodingKey {
    case entries
    case resolvedPath = "resolved_path"
  }
}

// MARK: - Git

public struct RemoteGitInProgress: Codable, Hashable, Sendable {
  public var kind: String
  public var head: String
  public var onto: String?
}

public struct RemoteGitStatus: Codable, Hashable, Sendable {
  public var branch: String
  public var upstream: String?
  public var ahead: Int
  public var behind: Int
  public var dirtyCount: Int
  public var stashCount: Int
  public var conflictCount: Int
  public var detached: Bool
  public var lastFetchAt: Double?
  public var inProgress: RemoteGitInProgress?
  public var diffAdditions: Int?
  public var diffDeletions: Int?

  enum CodingKeys: String, CodingKey {
    case branch, upstream, ahead, behind, detached
    case dirtyCount = "dirty_count"
    case stashCount = "stash_count"
    case conflictCount = "conflict_count"
    case lastFetchAt = "last_fetch_at"
    case inProgress = "in_progress"
    case diffAdditions = "diff_additions"
    case diffDeletions = "diff_deletions"
  }
}

public struct RemoteGitBranch: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var scope: Scope
  public var remote: String?
  public var isCurrent: Bool
  public var upstream: String?
  public var ahead: Int
  public var behind: Int
  public var lastCommitSubject: String?
  public var lastCommitAt: Double?
  /// Nil from computers older than the field.
  public var pinned: Bool?

  public enum Scope: String, Codable, Sendable {
    case local, remote
  }

  public var id: String { "\(scope.rawValue):\(name)" }

  /// The ref git resolves: `origin/x` for a branch that only exists remotely.
  public var ref: String {
    scope == .remote ? "\(remote ?? "origin")/\(name)" : name
  }

  enum CodingKeys: String, CodingKey {
    case name, scope, remote, upstream, ahead, behind, pinned
    case isCurrent = "is_current"
    case lastCommitSubject = "last_commit_subject"
    case lastCommitAt = "last_commit_at"
  }
}

/// One commit in a branch's history.
public struct RemoteCommit: Codable, Hashable, Sendable, Identifiable {
  public var hash: String
  public var shortHash: String
  public var subject: String
  public var body: String
  public var author: String
  /// ISO 8601.
  public var date: String
  public var refs: String

  public var id: String { hash }

  enum CodingKeys: String, CodingKey {
    case hash, subject, body, author, date, refs
    case shortHash = "short_hash"
  }
}

/// A commit on only one side of a branch comparison.
public struct RemoteCommitSummary: Codable, Hashable, Sendable, Identifiable {
  public var hash: String
  public var subject: String
  public var author: String
  /// Epoch ms.
  public var timestamp: Double

  public var id: String { hash }
}

/// How two branches diverged.
public struct RemoteBranchCompare: Codable, Hashable, Sendable {
  public var leftOnly: [RemoteCommitSummary]
  public var rightOnly: [RemoteCommitSummary]
  public var mergeBase: String?
  public var wouldConflict: Bool

  enum CodingKeys: String, CodingKey {
    case leftOnly = "left_only"
    case rightOnly = "right_only"
    case mergeBase = "merge_base"
    case wouldConflict = "would_conflict"
  }
}

// MARK: - Endpoints

public struct RemoteEndpoint: Codable, Hashable, Sendable {
  public enum Kind: String, Codable, Sendable {
    case lan, tailscale, cloudflare

    /// Lower is simpler; probed in this order.
    public var priority: Int {
      switch self {
      case .lan: 0
      case .tailscale: 1
      case .cloudflare: 2
      }
    }

    public var label: String {
      switch self {
      case .lan: "Local network"
      case .tailscale: "Tailscale"
      case .cloudflare: "Cloudflare tunnel"
      }
    }
  }

  public var kind: Kind
  public var url: String
  public var priority: Int

  public init(kind: Kind, url: String, priority: Int) {
    self.kind = kind
    self.url = url
    self.priority = priority
  }
}

// MARK: - Notifications

public struct RemoteNotificationAction: Codable, Hashable, Sendable {
  public var id: String
  public var title: String

  public init(id: String, title: String) {
    self.id = id
    self.title = title
  }
}

public struct RemoteNotification: Codable, Hashable, Sendable {
  public enum Kind: String, Codable, Sendable {
    case failed, finished, permission, push
    /// A plan limit crossed the computer's warning threshold.
    case usage
  }

  public var agentId: String?
  public var sessionId: String?
  /// The prompt an action answers; only set for `kind: .permission`.
  public var toolUseId: String?
  public var kind: Kind
  public var title: String
  public var body: String
  /// The Claude account a usage warning's Switch moves to.
  public var accountId: String?
  /// A teammate's message: the chat a tap opens.
  public var teammateId: String?
  public var threadId: String?
  public var actions: [RemoteNotificationAction]

  public init(
    agentId: String?, sessionId: String?, toolUseId: String?,
    kind: Kind, title: String, body: String, accountId: String? = nil,
    teammateId: String? = nil, threadId: String? = nil,
    actions: [RemoteNotificationAction]
  ) {
    self.agentId = agentId
    self.sessionId = sessionId
    self.toolUseId = toolUseId
    self.kind = kind
    self.title = title
    self.body = body
    self.accountId = accountId
    self.teammateId = teammateId
    self.threadId = threadId
    self.actions = actions
  }

  enum CodingKeys: String, CodingKey {
    case kind, title, body, actions
    case agentId = "agent_id"
    case sessionId = "session_id"
    case toolUseId = "tool_use_id"
    case accountId = "account_id"
    case teammateId = "teammate_id"
    case threadId = "thread_id"
  }

  /// What this notification replaces, or nil to let it stack. Mirrors
  /// `collapseSubject` on the desktop: turn results supersede per agent,
  /// pending approvals are distinct decisions, MCP pushes and teammate messages never replace.
  public var collapseIdentifier: String? {
    if teammateId != nil { return nil }
    return switch kind {
    case .finished, .failed: agentId.map { "agent-\($0)" }
    case .permission: toolUseId.map { "prompt-\($0)" }
    case .push, .usage: nil
    }
  }
}

// MARK: - Claude accounts

/// A signed-in Claude account on the computer, and which of its two problems is
/// currently blocking it. `rateLimited` and `needsReauth` are deliberately not
/// one flag: a spent quota has healthy credentials and fixes itself, an expired
/// sign-in needs the user to sign in again.
public struct RemoteClaudeAccount: Codable, Hashable, Sendable, Identifiable {
  public enum AccountType: String, Codable, Sendable {
    case claudeai, console
  }

  public var id: String
  public var label: String?
  public var email: String?
  public var orgName: String?
  public var subscriptionType: String?
  public var needsReauth: Bool
  public var rateLimited: Bool
  public var accountType: AccountType

  /// What the list shows as its primary line.
  public var displayName: String { label ?? email ?? id }

  /// "Max · Acme" — the plan and org, whichever are known.
  public var subtitle: String {
    [subscriptionType, orgName]
      .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
      .filter { !$0.isEmpty }
      .joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case id, label, email
    case orgName = "org_name"
    case subscriptionType = "subscription_type"
    case needsReauth = "needs_reauth"
    case rateLimited = "rate_limited"
    case accountType = "account_type"
  }
}

/// Where an interactive sign-in has got to. The browser opens on the computer,
/// so a phone can only finish over the paste-a-code path — `needsCode` is what
/// tells it that path is the one available.
public struct RemoteClaudeLoginState: Codable, Hashable, Sendable {
  public var pending: Bool
  public var needsCode: Bool
  /// Set once the attempt is over: how it ended.
  public var ok: Bool?
  public var error: String?

  public init(
    pending: Bool, needsCode: Bool, ok: Bool? = nil, error: String? = nil
  ) {
    self.pending = pending
    self.needsCode = needsCode
    self.ok = ok
    self.error = error
  }

  enum CodingKeys: String, CodingKey {
    case pending, ok, error
    case needsCode = "needs_code"
  }
}
