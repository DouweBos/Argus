import ArgusKit
import Foundation
import Observation

/// One computer's data and every action on it, over whichever `HostBackend`
/// reaches it. Views read slices and call actions; the backend pushes events
/// back in through `handle(_:)`.
///
/// The store outlives its backend: an app attaches a fresh one on every
/// connect and `reset()`s when it moves to a different computer, so nothing
/// from the previous one bleeds into the next.
@MainActor
@Observable
public final class HostStore {
  // MARK: Connection
  //
  // Setters are module-internal rather than `private(set)`: the store is split
  // across several files to stay readable, and Swift scopes `private(set)` to
  // one file. Views read them; only the store's own extensions write them.

  public internal(set) var connection: Transport.State = .offline

  /// This device's grants. The app seeds them from what it knows about the
  /// host and refreshes them on connect.
  public var capabilities: [String] = []
  public var hasControl: Bool { capabilities.contains("control") }
  /// What this computer's platform lets it do; a Mac's until it says otherwise.
  public var hostFeatures: ArgusProtocol.HostFeatures = .mac

  // MARK: Per-host data

  public internal(set) var projects: [RemoteProject] = [] {
    didSet { ProjectColors.shared.publish(projects, from: self) }
  }
  /// The computer's sidebar folders, in order; empty on older computers.
  public internal(set) var projectFolders: [RemoteProjectFolder] = []
  /// The host takes folder colours, icons and project colours; false on older computers.
  public internal(set) var projectLooks = false
  /// Whether `projects`, `recentAgents` and `devices` have been fetched from
  /// this computer yet — until then an empty list means "not known", not "none".
  public internal(set) var projectsLoaded = false
  public internal(set) var recentAgentsLoaded = false
  public internal(set) var devicesLoaded = false
  public internal(set) var sessionsByRepo: [String: [RemoteSession]] = [:]
  public internal(set) var agentsByRepo: [String: [RemoteAgentStatus]] = [:]
  /// Every agent across every project, for the home "Recent agents" section.
  public internal(set) var recentAgents: [RemoteAgentStatus] = []
  /// Sessions that belong to no project, each in its own directory.
  public internal(set) var scratchPads: [RemoteSession] = []
  /// Sessions outside every project, fetched by id — an automation run's host
  /// session lives in the run's own folder, so no project lists it.
  public internal(set) var adoptedSessions: [String: RemoteSession] = [:]
  /// LLM runners this computer has registered, for the spawn sheet's picker.
  public internal(set) var runners: [RemoteRunner] = []
  /// Linear and Figma as this computer has them connected; empty until loaded.
  public internal(set) var integrations: [ArgusProtocol.IntegrationStatus] = []
  /// Linear issues a chat linked to, by identifier, for their cards; nil once Linear said it has none.
  public internal(set) var linkedLinearIssues: [String: LinearIssue?] = [:]
  /// Whether each project's repository is on GitHub, as far as its issues go; absent until asked.
  public internal(set) var githubIssueRepos: [String: Bool] = [:]
  /// The computer's Slack workspaces; nil until loaded or on a computer without Slack.
  public internal(set) var slackOverview: ArgusProtocol.SlackOverview?
  public internal(set) var stoppedByRepo: [String: [RemoteStoppedAgent]] = [:]
  /// Stopped agents a link already resumed, so opening it again doesn't resume a second copy.
  var resumedAs: [String: String] = [:]
  public internal(set) var messagesByAgent: [String: [RemoteMessage]] = [:]
  /// Locally-appended user messages awaiting confirmation in the next snapshot.
  public internal(set) var optimisticByAgent: [String: [RemoteMessage]] = [:]
  /// Messages that never reached the computer, kept with their payload so a
  /// retry re-sends them instead of making you retype.
  public internal(set) var failedByAgent: [String: [FailedSend]] = [:]
  /// The message the next send replies to, picked from a transcript; one at a time, see `HostStore+Reply`.
  public internal(set) var replyQuote: ReplyQuote?
  /// The computer's queue per agent — messages waiting on a busy agent.
  public internal(set) var queuedByAgent: [String: [RemoteQueuedMessage]] = [:]
  /// Queue adds still in flight. Separate from `queuedByAgent` because a queue
  /// event can replace that list before the computer has our add.
  public internal(set) var sendingQueuedByAgent: [String: [RemoteQueuedMessage]] = [:]
  public internal(set) var tasksByAgent: [String: [RemoteTask]] = [:]
  public internal(set) var todosByAgent: [String: [RemoteTodo]] = [:]
  /// Replies suggested once each agent's last turn ended; absent when none.
  public internal(set) var followUpsByAgent: [String: [String]] = [:]
  /// Side questions asked of each agent, oldest first; never part of its transcript.
  public internal(set) var sideQuestionsByAgent: [String: [SideQuestion]] = [:]
  /// The assistant's chat once opened on this host.
  public internal(set) var assistant: ArgusProtocol.OpenedAssistant?
  /// Why the chat last failed to open, for its banner's Try again; nil while it opens or once it has.
  public internal(set) var assistantOpenError: String?
  /// Assistant setting changes by id, for their cards' Undo.
  public internal(set) var assistantChanges: [String: ArgusProtocol.AssistantChange] = [:]
  public internal(set) var assistantUndoing: Set<String> = []
  /// Changes a card asked the host about, so one it doesn't know isn't asked for again.
  @ObservationIgnored var assistantChangesAskedFor: Set<String> = []
  /// The block each running agent is writing, until its message lands; see `HostStore+Drafts`.
  public internal(set) var draftsByAgent: [String: AgentReplyDraft] = [:]
  /// Name of the tool currently executing per agent — drives the activity row.
  public internal(set) var pendingToolByAgent: [String: String] = [:]
  /// Cursor for the next older page per agent; nil means the start is reached.
  public internal(set) var prevBeforeByAgent: [String: Double] = [:]
  /// Why a saved chat's transcript couldn't be read, so it isn't mistaken for an empty one.
  public internal(set) var transcriptErrorByAgent: [String: String] = [:]
  public internal(set) var gitStatusBySession: [String: RemoteGitStatus] = [:]
  /// Sessions this client merged into their base, so their cards can offer deleting them.
  public internal(set) var mergedSessionIds: Set<String> = []
  /// Root checkouts being pulled from a project's menu; kept here so the guard outlives the view that asked.
  public internal(set) var pullingRootIds: Set<String> = []
  public internal(set) var prompts: [String: RemotePermissionRequest] = [:]
  /// Prompts this client just answered — clears the inline form instantly,
  /// before the round trip lands.
  public internal(set) var answered: Set<String> = []
  /// Transcript images, fetched as they come into view and kept by sha256.
  @ObservationIgnored public let chatImages = ChatImageCache(disk: ChatImageDiskCache.appDefault())
  public internal(set) var capabilitiesByAgent: [String: RemoteAgentCapabilities] = [:]
  /// A start composer's slash commands and models, per session, before its agent exists.
  public internal(set) var startOptionsBySession: [String: RemoteAgentCapabilities] = [:]
  /// The session this client last said it shows, said again after a reconnect.
  public internal(set) var viewingSessionId: String?
  var viewingRunnerId: String?
  var viewingToken = 0
  /// Each agent's MCP servers as last fetched, and why the last fetch failed.
  public internal(set) var mcpServersByAgent: [String: AgentMcpServers] = [:]
  public internal(set) var mcpServersErrorByAgent: [String: String] = [:]
  /// What's under way on one MCP server, keyed by `mcpServerKey`.
  public internal(set) var mcpServerActivity: [String: McpServerActivity] = [:]
  public internal(set) var statusByAgent: [String: RemoteAgentStatus] = [:]
  /// Agents the computer no longer has — e.g. a finished automation run's,
  /// which is shut down when the run settles. Their transcript can outlive them.
  public internal(set) var goneAgents: Set<String> = []
  /// Locally-chosen effort per agent; the monitor snapshot doesn't carry it.
  public internal(set) var effortByAgent: [String: String] = [:]
  public internal(set) var devices: [RemoteDevice] = []
  /// Other Macs the computer streams simulators from over SSH. Read-only here.
  public internal(set) var deviceHosts: [RemoteDeviceHost] = []
  /// Claude accounts signed in on the computer, and which one new agents run
  /// as. `nil` until the first load — an empty list would look like "signed
  /// out everywhere" rather than "not fetched yet".
  public internal(set) var claudeAccounts: [RemoteClaudeAccount]?
  public internal(set) var activeClaudeAccountId: String?
  /// Every other runner's sign-in, nil until the first answer.
  public internal(set) var runnerAccounts: [ArgusProtocol.RunnerAccount]?
  /// The ACP Registry's agents, nil until the first answer.
  public internal(set) var runnerRegistry: ArgusProtocol.RunnerRegistryListing?
  /// Plan limits per Claude account; `nil` until the first load.
  public internal(set) var usageLimits: ArgusProtocol.ClaudeUsageLimits?
  /// Why the last usage load failed, cleared by the next success.
  public internal(set) var usageLimitsError: String?
  public internal(set) var usageLimitsLoading = false
  /// Tokens and cost for the last range loaded; `nil` until the first load.
  public internal(set) var usageSummary: ArgusProtocol.ClaudeUsageSummary?
  public internal(set) var usageSummaryError: String?
  /// The range a summary request is in flight for.
  public internal(set) var usageSummaryLoadingRange: ArgusProtocol.UsageRange?
  /// Hand-set and list model prices; `nil` until the price editor loads them.
  public internal(set) var usagePrices: ArgusProtocol.UsagePrices?
  public internal(set) var usagePricesError: String?
  /// Which models Usage counts; `nil` until the editor loads it, empty when unset.
  public internal(set) var usageModelFilter: ArgusProtocol.UsageModelFilter?
  public internal(set) var usageModelFilterError: String?
  /// The "Star Argus on GitHub" card is due; the host decides, every client shows it.
  public internal(set) var starPromptDue = false
  /// Runner CLIs with a newer version; nil until the first answer.
  public internal(set) var runnerUpdates: ArgusProtocol.RunnerUpdatesState?
  /// This computer's custom widgets with their last values, newest first; kept live by `widgets.changed`.
  public internal(set) var customWidgets: [ArgusProtocol.CustomWidget] = []
  public internal(set) var customWidgetsLoaded = false
  public internal(set) var customWidgetsError: String?
  /// The Widgets screen's starting points, previewed on fixture data.
  public internal(set) var widgetTemplates: [ArgusProtocol.WidgetTemplate] = []
  /// Widgets with a refresh asked for and not yet answered.
  public internal(set) var widgetsRefreshing: Set<String> = []
  /// A model "Set price" asked the price editor to add, taken when it opens.
  public var pendingPriceModel: String?
  /// The computer's in-flight Claude sign-in, if any.
  public internal(set) var claudeLogin: RemoteClaudeLoginState? {
    didSet { if claudeLogin?.pending != true { claudeLoginURL = nil } }
  }
  /// The sign-in page of the attempt in `claudeLogin`, for reopening it.
  public internal(set) var claudeLoginURL: String?
  /// Clones on the computer, keyed by id, as `projects.clone` events leave them.
  public internal(set) var clones: [String: ArgusProtocol.CloneJob] = [:]
  /// Fold and orientation for watched devices, keyed by device id.
  public internal(set) var deviceStates: [String: RemoteDeviceState] = [:]
  /// Who is driving each watched device, and this connection's own id so the
  /// app can tell "someone else" from "me".
  public internal(set) var deviceClaims: [String: RemoteDeviceClaimState] = [:]
  public internal(set) var connectionId: String?
  /// Touches, keys and buttons, sent in the order they happened.
  @ObservationIgnored let deviceInput = DeviceInputQueue()

  /// The most recent error worth showing, if any.
  public internal(set) var lastError: String?
  /// Why the last Pause was refused, until dismissed.
  public internal(set) var pauseRefusal: PauseRefusalNotice?

  /// Draft diff comments per session, until they're sent to an agent.
  public let reviews = DiffReviewDrafts()
  public let reviewGuides = ReviewGuides()

  /// While offline, when the oldest saved answer on screen was saved; nil
  /// while everything shown came from the connection.
  public internal(set) var savedAsOf: Date?
  /// Replies waiting for the connection, per agent; see `HostStore+Offline`.
  public internal(set) var outboxByAgent: [String: [FailedSend]] = [:]

  // MARK: Collaborators

  public internal(set) var backend: (any HostBackend)?
  @ObservationIgnored public var hooks: HostStoreHooks
  /// The phone's saved answers and outbox for this computer; the Mac has neither.
  var savedAnswers: SavedAnswers?
  @ObservationIgnored var outbox: Outbox?
  @ObservationIgnored var outboxFlushing = false

  @ObservationIgnored private var pump: Task<Void, Never>?
  /// Sessions created here that the host doesn't list yet (still setting up).
  @ObservationIgnored var creatingSessions: [String: RemoteSession] = [:]
  /// Debounces transcript refetches: a burst of agent events becomes one call.
  @ObservationIgnored private var refetchTimers: [String: Task<Void, Never>] = [:]
  /// Where each held transcript sits among the host's deltas; see `HostStore+TranscriptSync`.
  @ObservationIgnored var transcriptSync: [String: TranscriptSync] = [:]
  /// The epoch each held transcript was last paged in; survives a reconnect so
  /// a restarted host's re-seeded conversation replaces it rather than merging.
  @ObservationIgnored var heldEpochs: [String: String] = [:]
  /// Tail fetches in flight per agent; deltas wait in `bufferedDeltas` until they land.
  @ObservationIgnored var tailFetches: [String: Int] = [:]
  @ObservationIgnored var bufferedDeltas: [String: [TranscriptDelta]] = [:]
  /// Agents a delta has arrived for since the last connect: their events need no refetch.
  @ObservationIgnored var deltaAgents: Set<String> = []
  /// Agents a view is showing, so a delta that can't be lined up is worth a refetch.
  @ObservationIgnored var watchedAgents: Set<String> = []

  /// Frames arrive far too fast for observable state, and a view registers its
  /// sink only after `devices.watch` returns — so the config message that
  /// arrives first is buffered until someone is listening.
  @ObservationIgnored var mediaSinks: [UInt16: @MainActor (MediaMessage) -> Void] = [:]
  @ObservationIgnored private var mediaBuffer: [UInt16: [MediaMessage]] = [:]
  private static let mediaBufferCap = 120
  /// Git status reads in flight, and those asked for again meanwhile; see `refreshGitStatus`.
  @ObservationIgnored var gitStatusLoading: Set<String> = []
  @ObservationIgnored var gitStatusStale: Set<String> = []
  /// Open composers sharing their draft; see `observeComposerDrafts`.
  @ObservationIgnored var composerDraftObservers: [ComposerDraftObserver] = []
  /// Views listening to raw `ipc` channels; see `observeIpc`.
  @ObservationIgnored var ipcObservers: [UUID: @MainActor (String, [JSONValue], Int) -> Void] = [:]
  /// Streaming terminal readers, by terminal id; see `followTerminal`.
  @ObservationIgnored var terminalObservers: [String: @MainActor (TerminalFeed.Live, Int) -> Void] = [:]
  /// Where each agent's applied queue sits among the host's events; see `applyQueue`.
  @ObservationIgnored var queueSeq: [String: Int] = [:]
  /// Running worktree searches, by search id; see `startFileSearch`.
  @ObservationIgnored var fileSearchObservers: [String: @MainActor (ArgusProtocol.CodeSearchEvent) -> Void] = [:]

  public static let transcriptPage = 80

  public init(hooks: HostStoreHooks = HostStoreHooks()) {
    self.hooks = hooks
    installChatImageFetcher()
  }

  // MARK: Lifecycle

  /// The app is reaching for a backend; shows as connecting until `attach`.
  public func beginConnecting() {
    connection = .connecting
  }

  /// Adopt a live backend and start listening to it.
  public func attach(_ backend: any HostBackend) async {
    pump?.cancel()
    // An error from while offline (the toast hides then) is about the connection this one replaces.
    if connection == .offline { lastError = nil }
    self.backend = wrapForOffline(backend)
    connection = .ready
    savedAsOf = nil
    // A new connection numbers its events from scratch.
    queueSeq = [:]
    let stream = await backend.events()
    // Event-driven reloads are background refreshes, and the tasks they start inherit it.
    pump = Task { [weak self] in
      await BackgroundRefresh.run {
        for await event in stream {
          await self?.handle(event)
        }
      }
    }
    followAgents()
    flushOutbox()
  }

  /// Drop the backend. Data stays until `reset()`, so a reconnect to the same
  /// computer doesn't blank the screen.
  public func detach() async {
    pump?.cancel()
    pump = nil
    for (_, timer) in refetchTimers { timer.cancel() }
    refetchTimers.removeAll()
    forgetTranscriptSync()
    draftsByAgent = [:]
    await backend?.disconnect()
    backend = savedAnswers.map(offlineBackend)
    connection = .offline
  }

  /// A connect that never produced a backend.
  public func connectFailed(_ message: String) {
    connection = .offline
    lastError = message
  }

  /// Forget everything fetched from the current computer.
  public func reset() {
    if liveBackend == nil { backend = nil }
    savedAnswers = nil
    outbox = nil
    savedAsOf = nil
    outboxByAgent = [:]
    creatingSessions = [:]
    projects = []
    projectFolders = []
    projectLooks = false
    projectsLoaded = false
    recentAgentsLoaded = false
    devicesLoaded = false
    hostFeatures = .mac
    sessionsByRepo = [:]
    agentsByRepo = [:]
    recentAgents = []
    scratchPads = []
    adoptedSessions = [:]
    integrations = []
    linkedLinearIssues = [:]
    slackOverview = nil
    stoppedByRepo = [:]
    messagesByAgent = [:]
    optimisticByAgent = [:]
    failedByAgent = [:]
    replyQuote = nil
    queuedByAgent = [:]
    sendingQueuedByAgent = [:]
    queueSeq = [:]
    tasksByAgent = [:]
    todosByAgent = [:]
    followUpsByAgent = [:]
    sideQuestionsByAgent = [:]
    assistant = nil
    assistantOpenError = nil
    assistantChanges = [:]
    assistantUndoing = []
    assistantChangesAskedFor = []
    pendingToolByAgent = [:]
    draftsByAgent = [:]
    prevBeforeByAgent = [:]
    transcriptErrorByAgent = [:]
    gitStatusBySession = [:]
    prompts = [:]
    answered = []
    chatImages.reset()
    capabilitiesByAgent = [:]
    startOptionsBySession = [:]
    viewingSessionId = nil
    viewingRunnerId = nil
    mcpServersByAgent = [:]
    mcpServersErrorByAgent = [:]
    mcpServerActivity = [:]
    statusByAgent = [:]
    goneAgents = []
    effortByAgent = [:]
    devices = []
    deviceHosts = []
    claudeAccounts = nil
    activeClaudeAccountId = nil
    runnerAccounts = nil
    runnerRegistry = nil
    usageLimits = nil
    usageLimitsError = nil
    usageLimitsLoading = false
    usageSummary = nil
    usageSummaryError = nil
    usageSummaryLoadingRange = nil
    usagePrices = nil
    usagePricesError = nil
    usageModelFilter = nil
    usageModelFilterError = nil
    starPromptDue = false
    runnerUpdates = nil
    customWidgets = []
    customWidgetsLoaded = false
    customWidgetsError = nil
    widgetTemplates = []
    widgetsRefreshing = []
    claudeLogin = nil
    clones = [:]
    deviceStates = [:]
    deviceClaims = [:]
    connectionId = nil
    lastError = nil
    mediaSinks = [:]
    mediaBuffer = [:]
    forgetTranscriptSync()
    heldEpochs = [:]
    watchedAgents = []
  }

  // MARK: Events

  func handle(_ event: HostEvent) async {
    switch event {
    case .state(let state):
      let reconnected = state == .ready && connection != .ready
      let changed = state != connection
      connection = state
      if changed { hooks.connectionChanged(state) }
      // Subscriptions belong to a connection; a fresh one starts with none.
      if state == .ready { savedAsOf = nil }
      // A resubscribe replays any block still being written.
      if state != .ready, !draftsByAgent.isEmpty { draftsByAgent = [:] }
      if reconnected {
        flushOutbox()
        resyncTranscripts()
        resyncQueues()
        followAgents()
        Task { await loadStarPrompt() }
        Task { await loadRunnerUpdates() }
        // The host forgot what a dropped connection was looking at.
        Task { await sendViewing() }
        notifyComposerDrafts(.reconnected)
      }
    case .media(let bytes):
      guard let message = MediaMessage.parse(bytes) else { return }
      deliver(message)
    case .event(let envelope):
      handle(envelope)
    }
  }

  func handle(_ envelope: EventEnvelope) {
    guard let name = RemoteEventName(rawValue: envelope.event) else { return }
    if name == .ipc { notifyIpcObservers(envelope) }
    switch name {
    case .hostEndpoints:
      struct Payload: Decodable { let endpoints: [RemoteEndpoint] }
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: Payload.self)
      else { return }
      hooks.endpointsChanged(payload.endpoints)

    case .permissionRequest:
      guard let request = try? ProtocolCodec.convert(
        envelope.payload, to: RemotePermissionRequest.self) else { return }
      prompts[promptKey(request.agentId, request.toolUseId)] = request
      refreshUnlessFollowing(request.agentId)

    case .permissionCancel:
      guard let cancel = try? ProtocolCodec.convert(
        envelope.payload, to: RemotePermissionCancel.self) else { return }
      prompts.removeValue(forKey: promptKey(cancel.agentId, cancel.toolUseId))
      refreshUnlessFollowing(cancel.agentId)

    case .agentStatus:
      guard let status = try? ProtocolCodec.convert(
        envelope.payload, to: RemoteAgentStatus.self) else { return }
      apply(status)

    case .agentQueue:
      struct Payload: Decodable {
        let agent_id: String
        let messages: [RemoteQueuedMessage]
      }
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: Payload.self)
      else { return }
      applyQueue(payload.messages, agentId: payload.agent_id, seq: envelope.seq)

    case .agentCapabilities:
      guard let agentId = envelope.agentId,
        let caps = try? ProtocolCodec.convert(
          envelope.payload, to: RemoteAgentCapabilities.self)
      else { return }
      capabilitiesByAgent[agentId] = caps

    case .agentEvent:
      // Never rendered raw — it only tells us the snapshot is stale.
      guard let agentId = envelope.agentId else { return }
      refreshUnlessFollowing(agentId)

    case .agentTranscript:
      guard let delta = try? ProtocolCodec.convert(envelope.payload, to: TranscriptDelta.self)
      else { return }
      receive(delta)

    case .agentComposerDraft:
      receiveComposerDraft(envelope)

    case .agentDraft:
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.Events.AgentDraft.self)
      else { return }
      receiveDraft(payload)

    case .deviceState:
      guard let state = try? ProtocolCodec.convert(
        envelope.payload, to: RemoteDeviceState.self) else { return }
      deviceStates[state.deviceId] = state

    case .deviceClaim:
      guard let claim = try? ProtocolCodec.convert(
        envelope.payload, to: RemoteDeviceClaimState.self) else { return }
      deviceClaims[claim.deviceId] = claim

    case .sessionsChanged:
      // Lists are held by the client, so a change on the computer is only
      // visible if it says so. A null repo means "something went; refetch
      // whatever you hold".
      struct Payload: Decodable { let repo_root: String? }
      let repoRoot = (try? ProtocolCodec.convert(
        envelope.payload, to: Payload.self))?.repo_root
      Task { await reloadSessions(for: repoRoot) }

    case .projectsChanged:
      Task { await refreshProjects() }

    case .projectsClone:
      guard let job = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.CloneJob.self) else { return }
      clones[job.id] = job

    case .assistantNavigate:
      guard let request = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.AssistantNavigate.self),
        request.client == nil || request.client == .current
      else { return }
      hooks.assistantNavigate(request.route)

    case .usageLimitsChanged:
      guard let account = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.ClaudeAccountLimits.self)
      else { return }
      mergeUsageLimits(account)

    case .starPromptChanged:
      guard let state = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.StarPromptState.self)
      else { return }
      starPromptDue = state.due

    case .widgetsChanged:
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.Events.WidgetsChanged.self)
      else { return }
      applyCustomWidgets(payload.widgets)

    case .runnerUpdatesChanged:
      guard let state = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.RunnerUpdatesState.self)
      else { return }
      runnerUpdates = state

    case .claudeAccountsChanged:
      struct Payload: Decodable {
        let accounts: [RemoteClaudeAccount]
        let active_id: String
      }
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: Payload.self)
      else { return }
      claudeAccounts = payload.accounts
      activeClaudeAccountId = payload.active_id

    case .claudeAccountsLogin:
      guard let state = try? ProtocolCodec.convert(
        envelope.payload, to: RemoteClaudeLoginState.self) else { return }
      claudeLogin = state

    case .notification:
      guard let notification = try? ProtocolCodec.convert(
        envelope.payload, to: RemoteNotification.self) else { return }
      hooks.notify(notification)

    case .terminalData:
      struct Payload: Decodable { let terminal_id: String; let data: String }
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: Payload.self),
        let data = Data(base64Encoded: payload.data)
      else { return }
      terminalObservers[payload.terminal_id]?(.data(data), envelope.seq)

    case .terminalExit:
      struct Payload: Decodable { let terminal_id: String; let exit_code: Int }
      guard let payload = try? ProtocolCodec.convert(envelope.payload, to: Payload.self)
      else { return }
      terminalObservers[payload.terminal_id]?(.exit(payload.exit_code), envelope.seq)

    case .filesSearch:
      guard let event = try? ProtocolCodec.convert(
        envelope.payload, to: ArgusProtocol.CodeSearchEvent.self) else { return }
      let searchId: String
      switch event {
      case .matches(let batch): searchId = batch.searchId
      case .done(let done): searchId = done.searchId
      case .unknown: return
      }
      fileSearchObservers[searchId]?(event)

    case .ipc:
      // Raw broadcasts reach admin devices only.
      handleRawBroadcast(envelope.payload)
    }
  }

  func apply(_ status: RemoteAgentStatus) {
    statusByAgent[status.agentId] = status
    if status.status != .running { clearDraft(status.agentId) }
    for (repo, agents) in agentsByRepo {
      if let index = agents.firstIndex(where: { $0.agentId == status.agentId }) {
        agentsByRepo[repo]?[index] = status
      }
    }
    if let index = recentAgents.firstIndex(where: { $0.agentId == status.agentId }) {
      recentAgents[index] = status
    } else {
      recentAgents.insert(status, at: 0)
    }
    hooks.agentsSeen([status.agentId])
  }

  public func promptKey(_ agentId: String, _ toolUseId: String) -> String {
    "\(agentId):\(toolUseId)"
  }

  public func imageKey(_ agentId: String, _ imageId: String) -> String {
    "\(agentId):\(imageId)"
  }

  /// A burst of events becomes one refetch — the snapshot is the truth, the
  /// events only say it moved.
  func scheduleTranscriptRefresh(_ agentId: String) {
    refetchTimers[agentId]?.cancel()
    refetchTimers[agentId] = Task { [weak self] in
      try? await Task.sleep(for: .milliseconds(300))
      guard !Task.isCancelled else { return }
      await self?.loadTranscript(agentId: agentId)
    }
  }

  // MARK: Media routing

  public func registerMediaSink(
    streamId: UInt16, _ sink: @escaping @MainActor (MediaMessage) -> Void
  ) -> () -> Void {
    mediaSinks[streamId] = sink
    for buffered in mediaBuffer.removeValue(forKey: streamId) ?? [] {
      sink(buffered)
    }
    return { [weak self] in
      Task { @MainActor in self?.mediaSinks.removeValue(forKey: streamId) }
    }
  }

  private func deliver(_ message: MediaMessage) {
    if let sink = mediaSinks[message.streamId] {
      sink(message)
      return
    }
    var buffered = mediaBuffer[message.streamId] ?? []
    buffered.append(message)
    if buffered.count > Self.mediaBufferCap { buffered.removeFirst() }
    mediaBuffer[message.streamId] = buffered
  }

  // MARK: Lookups

  /// The repo a session belongs to. Falls back to the agent's project name
  /// when its repo's sessions haven't been loaded yet (deep link into an
  /// agent), and gives up rather than guessing.
  public func repoRoot(forSessionId id: String) -> String? {
    for (repoRoot, sessions) in sessionsByRepo where sessions.contains(where: { $0.id == id }) {
      return repoRoot
    }
    if let loose = scratchPads.first(where: { $0.id == id }) ?? adoptedSessions[id] { return loose.repoRoot }
    guard
      let projectName = statusByAgent.values.first(where: { $0.sessionId == id })?.projectName
    else { return nil }

    return projects.first { $0.name == projectName }?.repoRoot
  }

  /// A scratch pad or automation run working in `repoRoot`, its own folder.
  /// The host lists agents by repo only for projects, so these go by session.
  public func sessionOutsideProjects(repoRoot: String) -> RemoteSession? {
    (scratchPads + adoptedSessions.values).first { $0.isOutsideProjects && $0.repoRoot == repoRoot }
  }

  /// Where a session works, as a person reads it. A run's folder is named by
  /// its run id, which is no name to show.
  public func placeName(of session: RemoteSession) -> String {
    switch session.kind {
    case .scratchPad: "Scratch pad"
    case .automationHost: "Automation"
    case .assistant: "Assistant"
    case .projectRoot, .worktree:
      projects.first { $0.repoRoot == session.repoRoot }?.name
        ?? URL(fileURLWithPath: session.repoRoot).lastPathComponent
    }
  }

  // MARK: Error surface

  public func report(_ error: Error, scope: String = "app") {
    guard !Self.isQuiet(error) else { return }
    lastError = Self.describe(error)
    hooks.errorReported(error, scope)
  }

  /// Put a message in front of the user without an underlying error.
  public func showError(_ message: String) {
    lastError = message
  }

  public func clearError() { lastError = nil }

  /// A task cancelled by a disappearing view or a newer refresh — never the user's problem.
  public nonisolated static func isCancellation(_ error: Error) -> Bool {
    error is CancellationError || (error as? URLError)?.code == .cancelled
  }

  /// The method a host too old for this client lacked, if that's what failed.
  /// Expected version skew, so callers count it rather than report it.
  public nonisolated static func unsupportedMethod(_ error: Error) -> String? {
    guard case Transport.TransportError.unsupported(let method, _) = error else { return nil }
    return method
  }

  /// A description worth putting in front of someone.
  ///
  /// `localizedDescription` on a `DecodingError` is "The data couldn't be read
  /// because it isn't in the correct format", which says nothing about which
  /// field drifted — and a mismatch against the desktop's schema is exactly
  /// the failure this client is most prone to.
  public nonisolated static func describe(_ error: Error) -> String {
    switch error {
    case let transport as Transport.TransportError:
      return transport.localizedDescription
    case let decoding as DecodingError:
      switch decoding {
      case .keyNotFound(let key, _):
        return "Unexpected reply: missing “\(key.stringValue)”."
      case .typeMismatch(_, let context), .valueNotFound(_, let context):
        let path = context.codingPath.map(\.stringValue).joined(separator: ".")
        return "Unexpected reply at “\(path.isEmpty ? "root" : path)”."
      case .dataCorrupted(let context):
        return "Unreadable reply: \(context.debugDescription)"
      @unknown default:
        return "Unexpected reply from the computer."
      }
    default:
      return error.localizedDescription
    }
  }
}
