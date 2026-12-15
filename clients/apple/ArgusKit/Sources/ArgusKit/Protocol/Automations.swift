import Foundation

/// Automations, their runs and the reports they write. Ported from
/// `packages/remote-protocol/src/{models,report}.ts`.
///
/// The list shape stays small; `RemoteAutomationDetail` carries the playbook,
/// guardrails and sources, and is only fetched for the one being edited.

public enum RemoteAutonomy: String, Codable, Sendable, CaseIterable {
  case autoMerge = "auto_merge"
  case draft, pr, propose

  /// Weakest first, the order the desktop ladder reads in.
  public static let allRungs: [RemoteAutonomy] = [.propose, .draft, .pr, .autoMerge]

  /// What picking this rung lets a run do.
  public var caption: String {
    switch self {
    case .propose: "Write a proposal into the inbox; touch nothing."
    case .draft: "Create the worktree, implement, commit — then stop."
    case .pr: "Draft, then push and open a draft PR."
    case .autoMerge: "PR, then merge once CI is green."
    }
  }

  public var label: String {
    switch self {
    case .autoMerge: "Auto-merge"
    case .draft: "Draft"
    case .pr: "Pull request"
    case .propose: "Propose"
    }
  }
}

/// A Slack channel an automation names: where its trigger listens or its report goes.
public struct RemoteSlackChannel: Codable, Hashable, Sendable {
  public var id: String
  public var name: String
  /// The workspace it's in; nil on automations saved before there were several.
  public var teamId: String?

  enum CodingKeys: String, CodingKey {
    case id, name
    case teamId = "team_id"
  }

  public init(id: String, name: String, teamId: String? = nil) {
    self.id = id
    self.name = name
    self.teamId = teamId
  }
}

public struct RemoteAutomation: Codable, Hashable, Sendable, Identifiable {
  public enum TriggerKind: String, Codable, Sendable {
    case manual, once, schedule, signal, slack, webhook

    /// A kind this build doesn't know reads as manual rather than failing the whole list.
    public init(from decoder: Decoder) throws {
      let raw = try decoder.singleValueContainer().decode(String.self)
      self = TriggerKind(rawValue: raw) ?? .manual
    }
  }

  public var id: String
  public var name: String
  public var description: String
  public var enabled: Bool
  public var triggerKind: TriggerKind
  /// 5-field cron — only for `.schedule`.
  public var cron: String?
  /// Local `YYYY-MM-DDTHH:mm` — only for `.once`. Nil from older computers.
  public var runAt: String?
  /// IANA zone `cron` or `runAt` is read in.
  public var timezone: String?
  /// The channel a `.slack` trigger listens in. Nil from older computers.
  public var slackChannel: RemoteSlackChannel?
  /// Null means it inherits the computer's default rung.
  public var autonomy: RemoteAutonomy?
  /// Project names, not paths — a path means nothing on a phone.
  public var projects: [String]
  public var lastRunAt: Double?
  public var nextRunAt: Double?
  public var running: Bool
  /// The teammate this is a duty of. Missing from older hosts.
  public var teammateId: String? = nil

  enum CodingKeys: String, CodingKey {
    case id, name, description, enabled, cron, timezone, autonomy, projects, running
    case teammateId = "teammate_id"
    case triggerKind = "trigger_kind"
    case slackChannel = "slack_channel"
    case runAt = "run_at"
    case lastRunAt = "last_run_at"
    case nextRunAt = "next_run_at"
  }
}

/// The limits a run is held to, whatever its playbook says.
public struct RemoteAutomationGuardrails: Codable, Hashable, Sendable {
  public var confidenceThreshold: Double
  public var maxConcurrentSessions: Double
  public var maxFilesChanged: Double
  public var maxCostUsdPerRun: Double
  public var maxRunMinutes: Double
  public var pathDenylist: [String]
  public var requireCleanCi: Bool
  public var retryOtherAccounts: Bool
  public var pushToExistingBranches: Bool

  public init(
    confidenceThreshold: Double = 0.8, maxConcurrentSessions: Double = 2,
    maxFilesChanged: Double = 25, maxCostUsdPerRun: Double = 0,
    maxRunMinutes: Double = 20, pathDenylist: [String] = [],
    requireCleanCi: Bool = true, retryOtherAccounts: Bool = true,
    pushToExistingBranches: Bool = false
  ) {
    self.confidenceThreshold = confidenceThreshold
    self.maxConcurrentSessions = maxConcurrentSessions
    self.maxFilesChanged = maxFilesChanged
    self.maxCostUsdPerRun = maxCostUsdPerRun
    self.maxRunMinutes = maxRunMinutes
    self.pathDenylist = pathDenylist
    self.requireCleanCi = requireCleanCi
    self.retryOtherAccounts = retryOtherAccounts
    self.pushToExistingBranches = pushToExistingBranches
  }

  // Hand-written so a host that predates `retry_other_accounts` or `push_to_existing_branches` still decodes.
  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    confidenceThreshold = try c.decode(Double.self, forKey: .confidenceThreshold)
    maxConcurrentSessions = try c.decode(Double.self, forKey: .maxConcurrentSessions)
    maxFilesChanged = try c.decode(Double.self, forKey: .maxFilesChanged)
    maxCostUsdPerRun = try c.decode(Double.self, forKey: .maxCostUsdPerRun)
    maxRunMinutes = try c.decode(Double.self, forKey: .maxRunMinutes)
    pathDenylist = try c.decode([String].self, forKey: .pathDenylist)
    requireCleanCi = try c.decode(Bool.self, forKey: .requireCleanCi)
    retryOtherAccounts = try c.decodeIfPresent(Bool.self, forKey: .retryOtherAccounts) ?? true
    pushToExistingBranches = try c.decodeIfPresent(Bool.self, forKey: .pushToExistingBranches) ?? false
  }

  enum CodingKeys: String, CodingKey {
    case confidenceThreshold = "confidence_threshold"
    case maxConcurrentSessions = "max_concurrent_sessions"
    case maxFilesChanged = "max_files_changed"
    case maxCostUsdPerRun = "max_cost_usd_per_run"
    case maxRunMinutes = "max_run_minutes"
    case pathDenylist = "path_denylist"
    case requireCleanCi = "require_clean_ci"
    case retryOtherAccounts = "retry_other_accounts"
    case pushToExistingBranches = "push_to_existing_branches"
  }
}

/// An event a signal trigger reacts to. A struct rather than an enum so a kind
/// a newer computer adds survives a round trip through the editor.
public struct RemoteSignalEvent: RawRepresentable, Codable, Hashable, Sendable {
  public var rawValue: String
  public init(rawValue: String) { self.rawValue = rawValue }

  public static let newIssue = RemoteSignalEvent(rawValue: "new_issue")
  public static let newPr = RemoteSignalEvent(rawValue: "new_pr")
  public static let assigned = RemoteSignalEvent(rawValue: "assigned")
  public static let reviewRequested = RemoteSignalEvent(rawValue: "review_requested")
  public static let ciFailed = RemoteSignalEvent(rawValue: "ci_failed")
  public static let mentioned = RemoteSignalEvent(rawValue: "mentioned")
  // Only fire from the trigger's Following list.
  public static let threadReply = RemoteSignalEvent(rawValue: "thread_reply")
  public static let channelMessage = RemoteSignalEvent(rawValue: "channel_message")
  public static let featureMentioned = RemoteSignalEvent(rawValue: "feature_mentioned")
  public static let prComment = RemoteSignalEvent(rawValue: "pr_comment")
  public static let projectIssue = RemoteSignalEvent(rawValue: "project_issue")
  public static let issueComment = RemoteSignalEvent(rawValue: "issue_comment")

  /// The picker's order.
  public static let all: [RemoteSignalEvent] = [
    .newIssue, .newPr, .assigned, .reviewRequested, .ciFailed, .mentioned,
  ]

  /// Events from followed items, by where they come from, in the picker's order.
  public static let followGroups: [(source: String, events: [RemoteSignalEvent])] = [
    ("Slack", [.threadReply, .channelMessage, .featureMentioned]),
    ("GitHub", [.prComment]),
    ("Linear", [.projectIssue, .issueComment]),
  ]

  public static var followEvents: [RemoteSignalEvent] { followGroups.flatMap(\.events) }

  public var label: String {
    switch self {
    case .newIssue: "New issue"
    case .newPr: "New pull request"
    case .assigned: "Assigned to me"
    case .reviewRequested: "Review requested"
    case .ciFailed: "My CI failed"
    case .mentioned: "Mentioned"
    case .threadReply: "New reply"
    case .channelMessage: "New message"
    case .featureMentioned: "Mentions a feature"
    case .prComment, .issueComment: "New comment"
    case .projectIssue: "New issue"
    default: rawValue.replacingOccurrences(of: "_", with: " ").capitalized
    }
  }

  /// When a follow-only event fires; nil for the rest.
  public var followHint: String? {
    switch self {
    case .threadReply: "A followed thread gets a reply"
    case .channelMessage: "A followed channel gets a message"
    case .featureMentioned: "A message names a followed PR's feature"
    case .prComment: "A followed PR gets a comment or review"
    case .projectIssue: "An issue is opened in a followed project"
    case .issueComment: "A followed issue gets a comment"
    default: nil
    }
  }
}

/// Whether an event-driven trigger starts a run per event or one for the lot.
public enum RemoteSignalFire: String, Codable, Hashable, Sendable, CaseIterable {
  case each, batch
  /// Signal triggers only: events wait for one run at `dailyAt`.
  case daily

  /// What a webhook offers; a daily run is a signal trigger's alone.
  public static let webhookCases: [RemoteSignalFire] = [.each, .batch]

  public init(from decoder: Decoder) throws {
    let raw = try decoder.singleValueContainer().decode(String.self)
    self = RemoteSignalFire(rawValue: raw) ?? .each
  }

  public var label: String {
    switch self {
    case .each: "One per event"
    case .batch: "One for everything new"
    case .daily: "Once a day at a set time"
    }
  }
}

/// A trigger that reacts to GitHub, GitLab and Linear events.
public struct RemoteAutomationSignal: Codable, Hashable, Sendable {
  public static let defaultRunsPerHour: Double = 4
  public static let runsPerHourRange: ClosedRange<Double> = 1...60

  public var on: [RemoteSignalEvent]
  /// Any-of; empty reacts to everything.
  public var labels: [String]
  public var fire: RemoteSignalFire
  public var maxRunsPerHour: Double
  /// Local `HH:mm` a `.daily` trigger runs at, in the automation's timezone.
  public var dailyAt: String?

  public static let defaultDailyAt = "09:00"

  public init(
    on: [RemoteSignalEvent] = [.newIssue], labels: [String] = [], fire: RemoteSignalFire = .each,
    maxRunsPerHour: Double = RemoteAutomationSignal.defaultRunsPerHour, dailyAt: String? = nil
  ) {
    self.on = on
    self.labels = labels
    self.fire = fire
    self.maxRunsPerHour = maxRunsPerHour
    self.dailyAt = dailyAt
  }

  enum CodingKeys: String, CodingKey {
    case on, labels, fire
    case maxRunsPerHour = "max_runs_per_hour"
    case dailyAt = "daily_at"
  }
}

/// One item a signal trigger follows. The host owns the list: editors read it
/// and change it through the follow methods, never by saving.
public struct RemoteSignalFollow: Codable, Hashable, Sendable, Identifiable {
  public enum Kind: String, Codable, Hashable, Sendable {
    case slackThread = "slack_thread"
    case slackChannel = "slack_channel"
    case pullRequest = "pull_request"
    case linearIssue = "linear_issue"
    case linearProject = "linear_project"
    case unknown

    public init(from decoder: Decoder) throws {
      let raw = try decoder.singleValueContainer().decode(String.self)
      self = Kind(rawValue: raw) ?? .unknown
    }
  }

  public struct Ref: Codable, Hashable, Sendable {
    public var channel: String?
    public var channelName: String?
    public var threadTs: String?
    /// GitHub `owner/name`.
    public var repo: String?
    public var number: Int?
    /// Linear issue key, e.g. `ENG-123`.
    public var identifier: String?
    public var projectId: String?

    public init(
      channel: String? = nil, channelName: String? = nil, threadTs: String? = nil, repo: String? = nil,
      number: Int? = nil, identifier: String? = nil, projectId: String? = nil
    ) {
      self.channel = channel
      self.channelName = channelName
      self.threadTs = threadTs
      self.repo = repo
      self.number = number
      self.identifier = identifier
      self.projectId = projectId
    }

    enum CodingKeys: String, CodingKey {
      case channel, repo, number, identifier
      case channelName = "channel_name"
      case threadTs = "thread_ts"
      case projectId = "project_id"
    }
  }

  public var id: String
  public var kind: Kind
  public var url: String
  public var title: String
  public var reason: String
  public var featureTerms: [String]
  /// The follow this one was derived from; it ends with it.
  public var parentId: String?
  /// What it was derived from, e.g. "#1234".
  public var via: String?
  /// Milliseconds since 1970.
  public var addedAt: Double
  /// Nil follows with no end.
  public var endsAt: Double?
  /// Set once it ended.
  public var endedAt: Double?
  /// Why Argus can't see it right now.
  public var unreachable: String?
  public var ref: Ref

  public init(
    id: String, kind: Kind, url: String, title: String, reason: String = "", featureTerms: [String] = [],
    parentId: String? = nil, via: String? = nil, addedAt: Double, endsAt: Double? = nil, endedAt: Double? = nil,
    unreachable: String? = nil, ref: Ref = .init()
  ) {
    self.id = id
    self.kind = kind
    self.url = url
    self.title = title
    self.reason = reason
    self.featureTerms = featureTerms
    self.parentId = parentId
    self.via = via
    self.addedAt = addedAt
    self.endsAt = endsAt
    self.endedAt = endedAt
    self.unreachable = unreachable
    self.ref = ref
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    kind = try c.decode(Kind.self, forKey: .kind)
    url = try c.decode(String.self, forKey: .url)
    title = try c.decode(String.self, forKey: .title)
    reason = try c.decodeIfPresent(String.self, forKey: .reason) ?? ""
    featureTerms = try c.decodeIfPresent([String].self, forKey: .featureTerms) ?? []
    parentId = try c.decodeIfPresent(String.self, forKey: .parentId)
    via = try c.decodeIfPresent(String.self, forKey: .via)
    addedAt = try c.decodeIfPresent(Double.self, forKey: .addedAt) ?? 0
    endsAt = try c.decodeIfPresent(Double.self, forKey: .endsAt)
    endedAt = try c.decodeIfPresent(Double.self, forKey: .endedAt)
    unreachable = try c.decodeIfPresent(String.self, forKey: .unreachable)
    ref = try c.decodeIfPresent(Ref.self, forKey: .ref) ?? .init()
  }

  enum CodingKeys: String, CodingKey {
    case id, kind, url, title, reason, via, unreachable, ref
    case featureTerms = "feature_terms"
    case parentId = "parent_id"
    case addedAt = "added_at"
    case endsAt = "ends_at"
    case endedAt = "ended_at"
  }
}

/// A trigger that runs when a signed POST reaches the automation's URL.
public struct RemoteAutomationWebhook: Codable, Hashable, Sendable {
  public var fire: RemoteSignalFire
  public var maxRunsPerHour: Double
  /// Nil while remote access is off: there is no public address to call.
  public var url: String?
  public var hasSecret: Bool

  public init(
    fire: RemoteSignalFire = .each, maxRunsPerHour: Double = RemoteAutomationSignal.defaultRunsPerHour,
    url: String? = nil, hasSecret: Bool = false
  ) {
    self.fire = fire
    self.maxRunsPerHour = maxRunsPerHour
    self.url = url
    self.hasSecret = hasSecret
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    fire = try c.decodeIfPresent(RemoteSignalFire.self, forKey: .fire) ?? .each
    maxRunsPerHour =
      try c.decodeIfPresent(Double.self, forKey: .maxRunsPerHour) ?? RemoteAutomationSignal.defaultRunsPerHour
    url = try c.decodeIfPresent(String.self, forKey: .url)
    hasSecret = try c.decodeIfPresent(Bool.self, forKey: .hasSecret) ?? false
  }

  enum CodingKeys: String, CodingKey {
    case fire, url
    case maxRunsPerHour = "max_runs_per_hour"
    case hasSecret = "has_secret"
  }
}

/// A freshly made webhook secret: shown once, never readable again.
public struct RemoteWebhookSecret: Codable, Hashable, Sendable {
  public var url: String?
  public var secret: String

  public init(url: String?, secret: String) {
    self.url = url
    self.secret = secret
  }
}

/// A signal source an automation can subscribe to, and whether it works on the
/// computer this phone is paired with.
public struct RemoteSignalSource: Codable, Hashable, Sendable, Identifiable {
  public enum Mode: String, Codable, Sendable {
    case agent, native
  }

  public var id: String
  public var label: String
  public var mode: Mode
  /// False when the source has nothing to answer with — no `gh`, no MCP.
  public var available: Bool
}

/// An LLM runner an automation can be pinned to.
public struct RemoteRunner: Codable, Hashable, Sendable, Identifiable {
  public struct Model: Codable, Hashable, Sendable {
    public var value: String
    public var displayName: String
    public var description: String?

    enum CodingKeys: String, CodingKey {
      case value, description
      case displayName = "display_name"
    }
  }

  public var id: String
  public var displayName: String
  public var isCustom: Bool
  /// Model applied when the automation pins none.
  public var defaultModel: String?
  /// Empty for runners that only learn their models from a live handshake.
  public var models: [Model]
  /// What the runner's CLI last reported, kept by the host; nil from older hosts.
  public var reportedModels: [RemoteModelInfo]?
  /// Rewind and fork a chat; nil from older hosts, where every runner could.
  public var supportsTranscriptFork: Bool?
  /// Side questions to a running agent; nil from older hosts, where every runner could.
  public var supportsSideQuestion: Bool?
  /// False when its CLI isn't installed on the computer; nil from older hosts.
  public var available: Bool?
  /// How to install it, when unavailable.
  public var unavailableReason: String?
  /// How Argus installs its CLI and signs in to it; nil when it can't.
  public var setup: Setup?
  /// The runner's mark; nil draws a generic glyph.
  public var icon: RunnerMark?

  /// The commands behind a runner's Install and Sign in.
  public struct Setup: Codable, Hashable, Sendable {
    public var installCommand: String?
    public var installUrl: String?
    public var loginCommand: String?
    /// Only the Accounts page signs out, and it reads the catalog's setup; never on the wire here.
    public var logoutCommand: String? = nil

    public init(
      installCommand: String? = nil, installUrl: String? = nil, loginCommand: String? = nil,
      logoutCommand: String? = nil
    ) {
      self.installCommand = installCommand
      self.installUrl = installUrl
      self.loginCommand = loginCommand
      self.logoutCommand = logoutCommand
    }

    public var canInstall: Bool { installCommand != nil || installUrl != nil }

    enum CodingKeys: String, CodingKey {
      case installCommand = "install_command"
      case installUrl = "install_url"
      case loginCommand = "login_command"
    }
  }

  /// Older hosts don't say, and every runner they listed could run.
  public var isAvailable: Bool { available ?? true }

  enum CodingKeys: String, CodingKey {
    case id, models, available, setup, icon
    case unavailableReason = "unavailable_reason"
    case reportedModels = "reported_models"
    case supportsTranscriptFork = "supports_transcript_fork"
    case supportsSideQuestion = "supports_side_question"
    case displayName = "display_name"
    case isCustom = "is_custom"
    case defaultModel = "default_model"
  }
}

/// Everything needed to edit one automation.
public struct RemoteAutomationDetail: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var name: String
  public var description: String
  public var enabled: Bool
  public var triggerKind: RemoteAutomation.TriggerKind
  public var cron: String?
  /// Local `YYYY-MM-DDTHH:mm` — only for `.once`.
  public var runAt: String?
  public var timezone: String?
  public var catchUp: Bool
  /// Only for `.signal`.
  public var signal: RemoteAutomationSignal?
  /// Only for `.webhook`.
  public var webhook: RemoteAutomationWebhook?
  /// Only for `.slack`; nil from older computers.
  public var slackChannel: RemoteSlackChannel?
  public var slackMatch: ArgusProtocol.SlackTriggerMatch?
  public var slackText: String?
  /// Also post each finished run's report to this channel.
  public var reportSlackChannel: RemoteSlackChannel?
  /// Full repo paths: an editor has to write them back unchanged.
  public var repoRoots: [String]
  public var sourceIds: [String]
  public var playbook: String
  /// The user's additions, appended after the playbook on every run. Nil from
  /// a computer too old to have them.
  public var extraInstructions: String?
  public var autonomy: RemoteAutonomy?
  public var model: String?
  /// Runner the run's agent is pinned to; nil follows the app default.
  public var runner: String?
  /// Claude account the run is pinned to; nil follows the active account, and
  /// is all a computer from before pins ever sends.
  public var claudeAccountId: String?
  public var guardrails: RemoteAutomationGuardrails
  /// Shell command that must exit 0 before a run starts; empty for none. Nil
  /// from a computer too old to run one.
  public var precheckCommand: String?
  public var precheckTimeoutSeconds: Double?
  /// Pick up the previous run's conversation. Nil from a computer too old to.
  public var continueConversation: Bool?
  /// A teammate's job: what an unset runner, model or account follows. Nil for
  /// a standalone automation and from older computers.
  public var teammateDefaults: TeammateDefaults?
  /// A signal trigger's Following list. Host-owned: never sent back on save.
  public var follows: [RemoteSignalFollow]?

  public struct TeammateDefaults: Codable, Hashable, Sendable {
    public var runner: String?
    public var model: String?
    public var claudeAccountId: String?

    public init(runner: String? = nil, model: String? = nil, claudeAccountId: String? = nil) {
      self.runner = runner
      self.model = model
      self.claudeAccountId = claudeAccountId
    }

    enum CodingKeys: String, CodingKey {
      case runner, model
      case claudeAccountId = "claude_account_id"
    }
  }

  public init(
    id: String = "", name: String = "", description: String = "",
    enabled: Bool = true, triggerKind: RemoteAutomation.TriggerKind = .schedule,
    cron: String? = "0 9 * * 1-5", runAt: String? = nil,
    timezone: String? = TimeZone.current.identifier, catchUp: Bool = true,
    signal: RemoteAutomationSignal? = nil, webhook: RemoteAutomationWebhook? = nil,
    repoRoots: [String] = [], sourceIds: [String] = [],
    playbook: String = "", extraInstructions: String? = nil,
    autonomy: RemoteAutonomy? = nil, model: String? = nil,
    runner: String? = nil, claudeAccountId: String? = nil,
    guardrails: RemoteAutomationGuardrails = .init(),
    slackChannel: RemoteSlackChannel? = nil, slackMatch: ArgusProtocol.SlackTriggerMatch? = nil,
    slackText: String? = nil, reportSlackChannel: RemoteSlackChannel? = nil,
    precheckCommand: String? = nil, precheckTimeoutSeconds: Double? = nil,
    continueConversation: Bool? = nil, teammateDefaults: TeammateDefaults? = nil,
    follows: [RemoteSignalFollow]? = nil
  ) {
    self.follows = follows
    self.teammateDefaults = teammateDefaults
    self.continueConversation = continueConversation
    self.precheckCommand = precheckCommand
    self.precheckTimeoutSeconds = precheckTimeoutSeconds
    self.slackChannel = slackChannel
    self.slackMatch = slackMatch
    self.slackText = slackText
    self.reportSlackChannel = reportSlackChannel
    self.id = id
    self.name = name
    self.description = description
    self.enabled = enabled
    self.triggerKind = triggerKind
    self.cron = cron
    self.runAt = runAt
    self.timezone = timezone
    self.catchUp = catchUp
    self.signal = signal
    self.webhook = webhook
    self.repoRoots = repoRoots
    self.sourceIds = sourceIds
    self.playbook = playbook
    self.extraInstructions = extraInstructions
    self.autonomy = autonomy
    self.model = model
    self.runner = runner
    self.claudeAccountId = claudeAccountId
    self.guardrails = guardrails
  }

  enum CodingKeys: String, CodingKey {
    case id, name, description, enabled, cron, timezone, playbook, autonomy, model, runner
    case guardrails, signal, webhook
    case triggerKind = "trigger_kind"
    case runAt = "run_at"
    case catchUp = "catch_up"
    case repoRoots = "repo_roots"
    case sourceIds = "source_ids"
    case extraInstructions = "extra_instructions"
    case claudeAccountId = "claude_account_id"
    case slackChannel = "slack_channel"
    case slackMatch = "slack_match"
    case slackText = "slack_text"
    case reportSlackChannel = "report_slack_channel"
    case precheckCommand = "precheck_command"
    case precheckTimeoutSeconds = "precheck_timeout_seconds"
    case continueConversation = "continue_conversation"
    case teammateDefaults = "teammate_defaults"
    case follows
  }
}

/// The editable half of an automation, as the gateway wants it: create sends
/// it whole, update sends the same shape and the host patches what it gets.
public struct RemoteAutomationInput: Codable, Hashable, Sendable {
  public var name: String
  public var description: String
  public var enabled: Bool
  public var triggerKind: RemoteAutomation.TriggerKind
  public var cron: String
  /// Sent only for `.once`, so an older computer never sees it.
  public var runAt: String?
  public var timezone: String
  public var catchUp: Bool
  /// Sent only for `.signal`.
  public var signal: RemoteAutomationSignal?
  /// Sent only for `.webhook`, without its url and secret flag.
  public var webhook: RemoteAutomationWebhook?
  public var slackChannel: RemoteSlackChannel?
  public var slackMatch: ArgusProtocol.SlackTriggerMatch?
  public var slackText: String?
  public var reportSlackChannel: RemoteSlackChannel?
  public var repoRoots: [String]
  public var sourceIds: [String]
  public var playbook: String
  public var extraInstructions: String?
  public var autonomy: RemoteAutonomy?
  public var model: String?
  public var runner: String?
  public var claudeAccountId: String?
  public var guardrails: RemoteAutomationGuardrails
  /// Sent only when the computer reported them, so an older one never sees them.
  public var precheckCommand: String?
  public var precheckTimeoutSeconds: Double?
  public var continueConversation: Bool?
  /// False leaves the saved trigger alone: rebuilding a Slack trigger from the
  /// flat wire fields would reset the settings only the Mac's host keeps.
  public var sendsTrigger = true

  public init(_ detail: RemoteAutomationDetail) {
    name = detail.name
    description = detail.description
    enabled = detail.enabled
    triggerKind = detail.triggerKind
    cron = detail.cron ?? ""
    runAt = detail.runAt
    timezone = detail.timezone ?? TimeZone.current.identifier
    catchUp = detail.catchUp
    signal = detail.triggerKind == .signal ? detail.signal ?? RemoteAutomationSignal() : nil
    webhook = detail.triggerKind == .webhook ? detail.webhook ?? RemoteAutomationWebhook() : nil
    slackChannel = detail.slackChannel
    slackMatch = detail.slackMatch
    slackText = detail.slackText
    reportSlackChannel = detail.reportSlackChannel
    repoRoots = detail.repoRoots
    sourceIds = detail.sourceIds
    playbook = detail.playbook
    extraInstructions = detail.extraInstructions
    autonomy = detail.autonomy
    model = detail.model
    runner = detail.runner
    claudeAccountId = detail.claudeAccountId
    guardrails = detail.guardrails
    precheckCommand = detail.precheckCommand?.trimmingCharacters(in: .whitespacesAndNewlines)
    precheckTimeoutSeconds = detail.precheckTimeoutSeconds
    continueConversation = detail.continueConversation
  }

  enum CodingKeys: String, CodingKey {
    case name, description, enabled, cron, timezone, playbook, autonomy, model, runner
    case guardrails, signal, webhook
    case triggerKind = "trigger_kind"
    case runAt = "run_at"
    case catchUp = "catch_up"
    case repoRoots = "repo_roots"
    case sourceIds = "source_ids"
    case extraInstructions = "extra_instructions"
    case claudeAccountId = "claude_account_id"
    case slackChannel = "slack_channel"
    case slackMatch = "slack_match"
    case slackText = "slack_text"
    case reportSlackChannel = "report_slack_channel"
    case precheckCommand = "precheck_command"
    case precheckTimeoutSeconds = "precheck_timeout_seconds"
    case continueConversation = "continue_conversation"
  }

  /// The trigger fields match what `detail` already has saved.
  public func keepsTrigger(of detail: RemoteAutomationDetail) -> Bool {
    let saved = RemoteAutomationInput(detail)
    return triggerKind == saved.triggerKind && cron == saved.cron && runAt == saved.runAt
      && timezone == saved.timezone && catchUp == saved.catchUp && slackChannel == saved.slackChannel
      && slackMatch == saved.slackMatch && slackText == saved.slackText
      && signal == saved.signal && webhook == saved.webhook
  }

  // `autonomy` and `model` go out as null rather than missing: null is
  // "inherit", which the host requires on create and needs to clear a patch.
  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(name, forKey: .name)
    try c.encode(description, forKey: .description)
    try c.encode(enabled, forKey: .enabled)
    if sendsTrigger {
      try c.encode(triggerKind, forKey: .triggerKind)
      try c.encode(cron, forKey: .cron)
      if triggerKind == .once { try c.encodeIfPresent(runAt, forKey: .runAt) }
      if triggerKind == .signal { try c.encodeIfPresent(signal, forKey: .signal) }
      if triggerKind == .webhook, let webhook {
        try c.encode(WebhookInput(fire: webhook.fire, maxRunsPerHour: webhook.maxRunsPerHour), forKey: .webhook)
      }
      try c.encode(timezone, forKey: .timezone)
      try c.encode(catchUp, forKey: .catchUp)
      if triggerKind == .slack {
        try c.encodeIfPresent(slackChannel, forKey: .slackChannel)
        try c.encodeIfPresent(slackMatch, forKey: .slackMatch)
        try c.encodeIfPresent(slackText, forKey: .slackText)
      }
    }
    try c.encode(reportSlackChannel, forKey: .reportSlackChannel)
    try c.encode(repoRoots, forKey: .repoRoots)
    try c.encode(sourceIds, forKey: .sourceIds)
    try c.encode(playbook, forKey: .playbook)
    try c.encodeIfPresent(extraInstructions, forKey: .extraInstructions)
    try c.encode(autonomy, forKey: .autonomy)
    try c.encode(model, forKey: .model)
    try c.encode(runner, forKey: .runner)
    try c.encode(claudeAccountId, forKey: .claudeAccountId)
    try c.encode(guardrails, forKey: .guardrails)
    try c.encodeIfPresent(precheckCommand, forKey: .precheckCommand)
    try c.encodeIfPresent(precheckTimeoutSeconds, forKey: .precheckTimeoutSeconds)
    try c.encodeIfPresent(continueConversation, forKey: .continueConversation)
  }

  private struct WebhookInput: Encodable {
    let fire: RemoteSignalFire
    let maxRunsPerHour: Double

    enum CodingKeys: String, CodingKey {
      case fire
      case maxRunsPerHour = "max_runs_per_hour"
    }
  }
}

public enum RemoteAutomationRunStatus: String, Codable, Sendable {
  case cancelled, failed, queued, running, skipped, succeeded
}

public struct RemoteAutomationRun: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var automationId: String
  public var automationName: String
  /// True for an ad-hoc run: nothing is persisted behind it.
  public var isQuick: Bool
  public var status: RemoteAutomationRunStatus
  public var triggerReason: String
  /// `triggerReason` for people ("Scheduled", "Assigned"). Absent from older computers.
  public var triggerLabel: String? = nil
  /// The issue or PR a single event fired it for, e.g. `acme/app#12`.
  public var triggerItem: String? = nil
  public var startedAt: Double
  public var finishedAt: Double?
  public var costUsd: Double?
  public var error: String?
  /// It wrote a report, nobody has read it, and nothing newer has replaced it.
  public var unreadReport: Bool
  /// Opened or dismissed. Absent from older computers, which never said.
  public var reportRead: Bool?
  /// First line of the report, truncated. Absent from older computers and runs without one.
  public var reportPreview: String?
  public var hostSessionId: String?
  public var hostAgentId: String?
  /// `continued` or `fell_back` for an automation that continues its
  /// conversation; nil otherwise, and from older computers.
  public var conversation: String?

  /// What a list row says under the name: the report, else why the run fired.
  public var summary: String {
    if let reportPreview, !reportPreview.isEmpty { return reportPreview }
    return triggerReason
  }

  /// Queued or running — the two states a Cancel button applies to.
  public var isActive: Bool {
    status == .queued || status == .running
  }

  /// A skipped run's `error` is why it didn't fire, not something that broke.
  public var isSkipped: Bool { status == .skipped }

  enum CodingKeys: String, CodingKey {
    case id, status, error
    case automationId = "automation_id"
    case automationName = "automation_name"
    case isQuick = "is_quick"
    case triggerReason = "trigger_reason"
    case triggerLabel = "trigger_label"
    case triggerItem = "trigger_item"
    case startedAt = "started_at"
    case finishedAt = "finished_at"
    case costUsd = "cost_usd"
    case unreadReport = "unread_report"
    case reportRead = "report_read"
    case reportPreview = "report_preview"
    case hostSessionId = "host_session_id"
    case hostAgentId = "host_agent_id"
    case conversation
  }
}

public enum RemoteReportTone: String, Codable, Sendable {
  case critical, info, positive, warning
}

/// A table cell: the schema allows a string or a number in the same column.
public enum RemoteCell: Codable, Hashable, Sendable {
  case string(String)
  case number(Double)

  public var text: String {
    switch self {
    case .string(let s): s
    case .number(let n): n == n.rounded() ? String(Int(n)) : String(n)
    }
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if let n = try? c.decode(Double.self) {
      self = .number(n)
    } else {
      self = .string(try c.decode(String.self))
    }
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .string(let s): try c.encode(s)
    case .number(let n): try c.encode(n)
    }
  }
}

public struct RemoteStatItem: Codable, Hashable, Sendable {
  public var label: String
  public var value: String
  /// Signed change vs the previous period; the sign picks the tone.
  public var delta: Double?
}

public struct RemoteListItem: Codable, Hashable, Sendable {
  public var text: String
  public var href: String?
  public var tone: RemoteReportTone?
}

/// The closed block union a run's report is built from. The computer validates
/// these, so anything that arrives here is well-formed.
public enum RemoteReportBlock: Codable, Hashable, Sendable {
  case heading(String)
  case markdown(String)
  case stats([RemoteStatItem])
  case table(columns: [String], rows: [[RemoteCell]])
  case list([RemoteListItem])
  case series(kind: String, labels: [String], values: [Double], label: String?)
  case proposals(ids: [String])
  case sessions(ids: [String])

  enum CodingKeys: String, CodingKey {
    case type, text, items, columns, rows, kind, labels, values, label, ids
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    switch try c.decode(String.self, forKey: .type) {
    case "heading":
      self = .heading(try c.decode(String.self, forKey: .text))
    case "markdown":
      self = .markdown(try c.decode(String.self, forKey: .text))
    case "stats":
      self = .stats(try c.decode([RemoteStatItem].self, forKey: .items))
    case "table":
      self = .table(
        columns: try c.decode([String].self, forKey: .columns),
        rows: try c.decode([[RemoteCell]].self, forKey: .rows))
    case "list":
      self = .list(try c.decode([RemoteListItem].self, forKey: .items))
    case "series":
      self = .series(
        kind: try c.decode(String.self, forKey: .kind),
        labels: try c.decode([String].self, forKey: .labels),
        values: try c.decode([Double].self, forKey: .values),
        label: try c.decodeIfPresent(String.self, forKey: .label))
    case "proposals":
      self = .proposals(ids: try c.decode([String].self, forKey: .ids))
    case "sessions":
      self = .sessions(ids: try c.decode([String].self, forKey: .ids))
    case let other:
      throw DecodingError.dataCorruptedError(
        forKey: .type, in: c, debugDescription: "unknown report block \(other)")
    }
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    switch self {
    case .heading(let t):
      try c.encode("heading", forKey: .type); try c.encode(t, forKey: .text)
    case .markdown(let t):
      try c.encode("markdown", forKey: .type); try c.encode(t, forKey: .text)
    case .stats(let items):
      try c.encode("stats", forKey: .type); try c.encode(items, forKey: .items)
    case .table(let columns, let rows):
      try c.encode("table", forKey: .type)
      try c.encode(columns, forKey: .columns); try c.encode(rows, forKey: .rows)
    case .list(let items):
      try c.encode("list", forKey: .type); try c.encode(items, forKey: .items)
    case .series(let kind, let labels, let values, let label):
      try c.encode("series", forKey: .type)
      try c.encode(kind, forKey: .kind)
      try c.encode(labels, forKey: .labels)
      try c.encode(values, forKey: .values)
      try c.encodeIfPresent(label, forKey: .label)
    case .proposals(let ids):
      try c.encode("proposals", forKey: .type); try c.encode(ids, forKey: .ids)
    case .sessions(let ids):
      try c.encode("sessions", forKey: .type); try c.encode(ids, forKey: .ids)
    }
  }
}

/// A note the user left on a run's report, and what it was allowed to do.
public struct RemoteRunFeedback: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  /// The user's words, verbatim.
  public var note: String
  /// The turn could withdraw or supersede proposals while answering this.
  public var allowClearing: Bool
  public var createdAt: Double

  enum CodingKeys: String, CodingKey {
    case id
    case note
    case allowClearing = "allow_clearing"
    case createdAt = "created_at"
  }
}

public struct RemoteAutomationRunDetail: Codable, Sendable {
  public var run: RemoteAutomationRun
  public var reportBlocks: [RemoteReportBlock]?
  public var reportMarkdown: String?
  /// What the user pushed back on after reading the report, oldest first.
  public var feedback: [RemoteRunFeedback]?

  enum CodingKeys: String, CodingKey {
    case run
    case reportBlocks = "report_blocks"
    case reportMarkdown = "report_markdown"
    case feedback
  }
}

// MARK: - Proposals

public struct RemoteProposalCta: Codable, Hashable, Sendable {
  public enum Kind: String, Codable, Sendable {
    case copyCommand = "copy_command"
    case deleteBranch = "delete_branch"
    case deletePaths = "delete_paths"
    case deleteSession = "delete_session"
    case openUrl = "open_url"
    case startSession = "start_session"
    /// A kind from a newer computer: renders no button instead of failing the whole inbox.
    case unknown

    public init(from decoder: Decoder) throws {
      self = Kind(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
  }

  public var kind: Kind
  public var label: String
  public var url: String?
  public var branch: String?
  /// `git branch -D` rather than `-d`.
  ///
  /// Absent, not null, when the automation never asked for it: the MCP tool
  /// that writes a proposal leaves this optional, and the gateway does not
  /// re-validate results against the stricter protocol schema on the way out.
  /// Decoding it as required fails the whole inbox on one such proposal.
  private var forceFlag: Bool?
  public var sessionId: String?
  /// What a `delete_paths` removes, as the run wrote them.
  public var paths: [String]?
  /// What a `copy_command` puts on the clipboard; Argus never runs it.
  public var command: String?

  public var force: Bool { forceFlag ?? false }

  enum CodingKeys: String, CodingKey {
    case kind, label, url, branch, paths, command
    case forceFlag = "force"
    case sessionId = "session_id"
  }
}

/// What a `delete_paths` cleanup freed, and any path that would not go.
public struct RemoteProposalCleanupResult: Codable, Hashable, Sendable {
  public struct Failure: Codable, Hashable, Sendable {
    public var path: String
    public var error: String
  }

  public var freedBytes: Double
  public var deleted: [String]
  public var missing: [String]
  public var failed: [Failure]

  public init(freedBytes: Double, deleted: [String], missing: [String], failed: [Failure]) {
    self.freedBytes = freedBytes
    self.deleted = deleted
    self.missing = missing
    self.failed = failed
  }

  enum CodingKeys: String, CodingKey {
    case deleted, missing, failed
    case freedBytes = "freed_bytes"
  }
}

public enum RemoteProposalStatus: String, Codable, Sendable {
  case accepted
  case autoStarted = "auto_started"
  case dismissed, pending
  /// You did what it asked, outside Argus. Agreement, not rejection.
  case resolved
  /// Cleared by a later run of the same automation, not by the user.
  case superseded, withdrawn
}

public struct RemoteProposal: Codable, Hashable, Sendable, Identifiable {
  /// How far a start has got; the host only reports it while one is in flight.
  public enum StartStage: String, Codable, Hashable, Sendable {
    case creatingWorktree = "creating_worktree"
    case settingUp = "setting_up"
    case startingAgent = "starting_agent"
  }

  public var id: String
  public var automationId: String
  public var automationName: String
  /// The run that raised it. Absent from computers older than this field.
  public var runId: String?
  public var title: String
  /// What the work is, in markdown.
  public var summary: String
  /// Why the run ranked it where it did.
  public var rationale: String
  /// 0..1, self-reported by the run's agent.
  public var confidence: Double
  public var cta: RemoteProposalCta?
  public var status: RemoteProposalStatus
  /// Project name, never a path.
  public var project: String?
  public var sourceLabel: String?
  public var sourceUrl: String?
  public var sessionId: String?
  /// The agent working it, once running. The start fields below are absent
  /// from computers older than them, so all three decode as optional.
  public var agentId: String?
  /// Non-nil only while a start is in flight.
  public var startStage: StartStage?
  /// Why the last start failed, readable. Cleared when a new start begins.
  public var startError: String?
  public var createdAt: Double
  /// The record behind a decision; absent from computers older than them.
  public var acceptedNote: String?
  public var dismissedReason: String?
  public var resolvedNote: String?
  /// A rework asked for and not yet picked up by a run.
  public var revisionRequest: String?
  public var clearedReason: String?
  public var clearedAt: Double?
  public var supersededBy: String?
  /// What a `delete_paths` cleanup freed.
  public var cleanupResult: RemoteProposalCleanupResult?

  enum CodingKeys: String, CodingKey {
    case id, title, summary, rationale, confidence, cta, status, project
    case automationId = "automation_id"
    case automationName = "automation_name"
    case runId = "run_id"
    case sourceLabel = "source_label"
    case sourceUrl = "source_url"
    case sessionId = "session_id"
    case agentId = "agent_id"
    case startStage = "start_stage"
    case startError = "start_error"
    case createdAt = "created_at"
    case acceptedNote = "accepted_note"
    case dismissedReason = "dismissed_reason"
    case resolvedNote = "resolved_note"
    case revisionRequest = "revision_request"
    case clearedReason = "cleared_reason"
    case clearedAt = "cleared_at"
    case supersededBy = "superseded_by"
    case cleanupResult = "cleanup_result"
  }
}

/// One file in an automation's memory: what a run carried forward for the next.
public struct RemoteAutomationMemory: Codable, Hashable, Sendable, Identifiable {
  public enum Kind: String, Codable, Hashable, Sendable, CaseIterable {
    case project, feedback, user, reference
  }

  public var name: String
  public var description: String
  public var type: Kind
  public var body: String
  public var updatedAt: Double

  public var id: String { name }

  public init(
    name: String = "", description: String = "", type: Kind = .project, body: String = "",
    updatedAt: Double = 0
  ) {
    self.name = name
    self.description = description
    self.type = type
    self.body = body
    self.updatedAt = updatedAt
  }

  enum CodingKeys: String, CodingKey {
    case name, description, type, body
    case updatedAt = "updated_at"
  }
}
