import ArgusCore
import ArgusKit
import Foundation
import GroveKit
import GroveUIKit
import Observation

/// One session's repository: GroveKit's engine and view models on its worktree,
/// kept current from a file watcher and the host's git broadcasts — agents
/// change worktrees underneath us. The Argus counterpart of Grove's
/// `RepositorySession`.
@MainActor
@Observable
final class GitWorkspace: GitHostSending {
  let sessionId: String
  let repoRoot: String
  let isProjectRoot: Bool
  /// On a paired host: git runs there, and its broadcasts stand in for a file watcher.
  let isRemote: Bool
  /// What this session's git can do.
  let features: GitFeatures
  let repository: GitRepository
  /// Runs git where the worktree is, for what GroveKit's engine doesn't wrap.
  let runner: any GitRunner
  /// One read of branches, tags and remotes per refresh, shared by every view.
  let refs: RepositoryRefs
  let workingCopy: WorkingCopyViewModel
  let history: HistoryViewModel
  let stashes: StashesViewModel
  let reflog: ReflogViewModel
  let branchesReview: BranchesReviewViewModel
  let blame: BlameViewModel
  /// The sidebar's refs: its actions run through the host like the toolbar's, failures in the banner.
  let refActions: RefActionsViewModel
  let refsModel: GitRefsModel
  /// The working copy's diff scoped to an agent turn or the whole branch.
  let scopedDiff: ScopedDiffModel
  /// The timeline's turns, and the turn diff it shows apart from the Changes tab's scope.
  let timeline: TimelineModel
  let timelineDiff: ScopedDiffModel
  let undo = GitUndoManager()

  /// The sub-view on screen; a refresh reloads it now and the rest on entry.
  var visible: GitRoute? {
    didSet { if visible != oldValue { Task { await refreshVisibleIfStale() } } }
  }
  /// Why the last git command the panel ran failed, typed for the banner's fixes.
  var failure: GitFailure?
  /// Runs the failed command again, for Retry and Stash and Retry.
  private(set) var retry: (@MainActor () async -> Void)?
  var canRetry: Bool { retry != nil }
  /// The commit's summary or description has the caret.
  var commitMessageFocused = false
  /// The last push, so Pull Then Push and Force Push can repeat it.
  var lastPush: GitCommand?
  var hostError: String? {
    get { failure?.message }
    set {
      guard newValue == nil else { return }
      failure = nil
      retry = nil
    }
  }
  /// A host-run command is in flight (fetch, pull, push, checkout, …).
  private(set) var hostBusy: String?
  /// The repository's "Hide LFS banners", from `user-project-settings.json`.
  var suppressLfsWarning = false
  /// Bumped by every refresh, so a view can key work on it.
  private(set) var generation = 0

  private var filteredHistory: [String: HistoryViewModel] = [:]
  private var filteredHistoryOrder: [String] = []
  private var tabGenerations: [String: Int] = [:]
  private var watcher: RepositoryWatcher?
  private var remoteActive = false
  private var isRefreshing = false
  private var needsAnotherRefresh = false
  private let host: HostStore

  var scope: String { isProjectRoot ? "project" : "session" }

  init(
    session: RemoteSession, repository: GitRepository, runner: any GitRunner, host: HostStore, isRemote: Bool = false
  ) {
    sessionId = session.id
    self.isRemote = isRemote
    repoRoot = session.repoRoot
    isProjectRoot = session.kind == .projectRoot
    features = GitFeatures.argus(isProjectRoot: session.kind == .projectRoot, isRemote: isRemote)
    self.repository = repository
    self.runner = runner
    self.host = host
    let refs = RepositoryRefs(repository: repository, readsStatus: false)
    self.refs = refs
    workingCopy = WorkingCopyViewModel(repository: repository, templateStore: CommitPreferences.templates)
    history = HistoryViewModel(repository: repository, refs: refs)
    stashes = StashesViewModel(repository: repository)
    reflog = ReflogViewModel(repository: repository)
    branchesReview = BranchesReviewViewModel(repository: repository, refs: refs)
    blame = BlameViewModel(repository: repository)
    refActions = RefActionsViewModel(repository: repository, refs: refs)
    refsModel = GitRefsModel(actions: refActions)
    scopedDiff = ScopedDiffModel(sessionId: session.id, repository: repository, host: host)
    timeline = TimelineModel(sessionId: session.id, host: host)
    timelineDiff = ScopedDiffModel(sessionId: session.id, repository: repository, host: host)
    let refresh: () async -> Void = { [weak self] in await self?.refreshAll() }
    let report: GroveKitActionHandler = { [weak self] in self?.report($0, success: $1) }
    // The working copy's only config change is switching to a saved identity.
    workingCopy.onAction = { [weak self] in
      if $0 == .config { self?.track(.identity, success: $1) } else { self?.report($0, success: $1) }
    }
    history.onAction = report
    stashes.onAction = report
    reflog.onAction = report
    branchesReview.onAction = report
    workingCopy.onRepositoryChanged = refresh
    workingCopy.undoManager = undo
    history.onRepositoryChanged = refresh
    history.undoManager = undo
    stashes.onRepositoryChanged = refresh
    reflog.onRepositoryChanged = refresh
    reflog.undoManager = undo
    branchesReview.onRepositoryChanged = refresh
    branchesReview.undoManager = undo
    let commands = HostGitCommands(
      sessionId: session.id, features: features, host: ViewModelGitHost(host: self), repository: repository,
      naming: GitWorkspaces.naming)
    stashes.commands = commands
    workingCopy.commands = commands
    history.commands = commands
    reflog.commands = commands
    branchesReview.commands = commands
    // The banner's commands report telemetry and show failures, so the view model reports neither again.
    refActions.commands = self.commands
    refActions.onRepositoryChanged = refresh
    refActions.undoManager = undo
  }

  // MARK: Lifecycle

  /// On screen: watch the worktree and its git state (a linked worktree
  /// ignores its siblings) and refresh.
  func start() async {
    Task { await loadSuppressLfsWarning() }
    if isRemote {
      // The worktree is on another disk; the host's broadcasts say when it moved.
      guard !remoteActive else { return }
      remoteActive = true
      return await refreshAll()
    }
    guard watcher == nil else { return }
    let watcher = RepositoryWatcher(path: repository.path, runner: runner) { [weak self] in
      Task { @MainActor in await self?.refreshAll() }
    }
    self.watcher = watcher
    await watcher.start()
    await refreshAll()
  }

  private func loadSuppressLfsWarning() async {
    guard
      let settings = try? await host.backend?.request(
        ArgusProtocol.Commands.GetUserProjectSettings.self, .init(repoRoot: repoRoot))
    else { return }
    suppressLfsWarning = settings.suppressLfsWarning == true
  }

  /// The first read, before the panel is ever shown; later ones come from `start`.
  func warm() async {
    guard generation == 0 else { return }
    await refreshAll()
  }

  /// Off screen: stop watching, keep what's loaded.
  func pause() {
    watcher?.stop()
    watcher = nil
    remoteActive = false
  }

  var isActive: Bool { watcher != nil || remoteActive }

  // MARK: Refresh

  /// Reload what reflects repository state. The visible tab reloads now;
  /// hidden history lists are marked stale and reload when shown.
  func refreshAll() async {
    guard !isRefreshing else { return needsAnotherRefresh = true }
    isRefreshing = true
    defer { isRefreshing = false }
    repeat {
      needsAnotherRefresh = false
      generation += 1
      let shown = visibleHistory
      for vm in [history] + Array(filteredHistory.values) where vm !== shown { vm.markStale() }
      let refsRead = refs.beginRefresh()
      async let working: Void = workingCopy.refresh()
      async let list: Void = reload(shown)
      async let tab: Void = refreshVisibleTab()
      // The sidebar's ahead/behind is the host's read, not GroveKit's; keep it in step.
      async let status: Void = host.refreshGitStatus(sessionId: sessionId)
      _ = await (refsRead.value, working, list, tab, status)
    } while needsAnotherRefresh
  }

  private func reload(_ vm: HistoryViewModel?) async { await vm?.reload() }

  /// The history list on screen, if any.
  var visibleHistory: HistoryViewModel? {
    guard let visible else { return nil }
    switch visible {
    case .history: return history
    case .branch: return history
    case .branches(let name?), .tags(let name): return name.isEmpty ? history : filteredHistory(for: name)
    case .branches(nil): return history
    default: return nil
    }
  }

  /// A history list filtered to one ref, cached so switching back keeps it.
  func filteredHistory(for ref: String) -> HistoryViewModel {
    if filteredHistoryOrder.last != ref {
      filteredHistoryOrder.removeAll { $0 == ref }
      filteredHistoryOrder.append(ref)
    }
    if let existing = filteredHistory[ref] { return existing }
    let vm = HistoryViewModel(repository: repository, refs: refs)
    vm.filterBranch = ref
    vm.onRepositoryChanged = { [weak self] in await self?.refreshAll() }
    vm.onAction = { [weak self] in self?.report($0, success: $1) }
    vm.undoManager = undo
    vm.commands = HostGitCommands(
      sessionId: sessionId, features: features, host: ViewModelGitHost(host: self), repository: repository,
      naming: GitWorkspaces.naming)
    filteredHistory[ref] = vm
    while filteredHistoryOrder.count > 8 {
      filteredHistory[filteredHistoryOrder.removeFirst()] = nil
    }
    return vm
  }

  /// Tab lists (stashes, reflog, branches review, blame) load on entry and
  /// on refresh while shown; stashes also whenever any exist, for the count.
  private func refreshVisibleTab() async {
    if visible != .stashes, !stashes.stashes.isEmpty || tabGenerations["stashes"] == nil {
      await refreshTab("stashes")
    }
    if let key = visibleTabKey { await refreshTab(key) }
  }

  private func refreshVisibleIfStale() async {
    if let history = visibleHistory { await history.loadIfNeeded() }
    guard let key = visibleTabKey, tabGenerations[key] != generation else { return }
    await refreshTab(key)
  }

  private var visibleTabKey: String? {
    switch visible {
    case .stashes: "stashes"
    case .reflog: "reflog"
    case .branchesReview: "branchesReview"
    case .blame: "blame"
    default: nil
    }
  }

  private func refreshTab(_ key: String) async {
    tabGenerations[key] = generation
    switch key {
    case "stashes": await stashes.refresh()
    case "reflog": await reflog.refresh()
    case "branchesReview": await branchesReview.refresh()
    case "blame":
      await blame.reloadFiles()
      if blame.selectedFile != nil { await blame.reload() }
    default: break
    }
  }

  // MARK: Host-run commands

  /// Runs one of the host's typed git commands — the Argus-specific flows
  /// (session branches, protected branches, merging into the base) live
  /// there — then refreshes. Nil and a banner on failure.
  @discardableResult
  func host<C: RemoteCommand>(
    _ command: sending C.Type, _ params: C.Params, label: String, track action: MacTelemetryEvent.GitAction? = nil
  ) async -> C.Result? {
    try? await sendShowingFailure(command, params, label: label, track: action)
  }

  /// Like `host`, throwing as well, for a dialog that shows the failure while the banner offers its fixes.
  func sendShowingFailure<C: RemoteCommand>(
    _ command: sending C.Type, _ params: C.Params, label: String, track action: MacTelemetryEvent.GitAction?
  ) async throws -> C.Result {
    do {
      return try await send(command, params, label: label, track: action)
    } catch {
      failure = GitFailure(error: error) ?? GitFailure.classify(HostStore.describe(error), operation: C.name)
      retry = { [weak self] in _ = await self?.host(command, params, label: label, track: action) }
      throw error
    }
  }

  /// The kit's mutations for this session through the host; a failure also lands in the banner.
  var commands: HostGitCommands {
    HostGitCommands(
      sessionId: sessionId, features: features, host: BannerGitHost(workspace: self), repository: repository,
      naming: GitWorkspaces.naming)
  }

  /// `commands` for checking out a layer of the session's own stack, which the host allows a worktree too.
  var stackLayerCommands: HostGitCommands {
    HostGitCommands(
      sessionId: sessionId, features: GitFeatures.argus(isProjectRoot: true, isRemote: isRemote),
      host: BannerGitHost(workspace: self), repository: repository, naming: GitWorkspaces.naming)
  }

  /// Like `host`, for a dialog that shows the failure itself.
  func send<C: RemoteCommand>(
    _ command: sending C.Type, _ params: C.Params, label: String, track action: MacTelemetryEvent.GitAction?
  ) async throws -> C.Result {
    guard let backend = host.backend else { throw CancellationError() }
    hostBusy = label
    defer { hostBusy = nil }
    do {
      let result = try await backend.request(command, params)
      hostError = nil
      if let action { track(action, success: true) }
      await refreshAll()
      await host.refreshGitStatuses(repoRoot: repoRoot)
      return result
    } catch {
      if let action { track(action, success: false) }
      await refreshAll()
      throw error
    }
  }

  /// A GroveKit mutation the host has no command for, with the busy state, telemetry and refresh a host one gets.
  func runLocally(label: String, track action: MacTelemetryEvent.GitAction?, _ work: () async throws -> Void) async throws {
    hostBusy = label
    defer { hostBusy = nil }
    do {
      try await work()
      hostError = nil
      if let action { track(action, success: true) }
      await refreshAll()
    } catch {
      if let action { track(action, success: false) }
      await refreshAll()
      throw error
    }
  }

  func willPush(_ command: GitCommand) {
    lastPush = command
  }

  /// A failure with nothing to repeat.
  func showFailure(_ failure: GitFailure) {
    self.failure = failure
    retry = nil
  }

  /// Fills the composer with Claude's message for the staged changes; a
  /// failure lands in the banner with Retry.
  func draftCommitMessage() async {
    hostBusy = "Drafting"
    defer { hostBusy = nil }
    do {
      guard let draft = try await host.draftCommitMessage(sessionId: sessionId) else { return }
      workingCopy.commitSubject = draft.summary
      workingCopy.commitBody = draft.description
      workingCopy.dismissAutoComplete()
      hostError = nil
    } catch {
      failure = GitFailure.classify(HostStore.describe(error), operation: "draft_commit_message")
      retry = { [weak self] in await self?.draftCommitMessage() }
    }
  }

  func track(_ action: MacTelemetryEvent.GitAction, success: Bool) {
    MacTelemetry.capture(.gitUsed(action: action, scope: scope, remote: isRemote, success: success))
  }

  /// A git action a GroveKit view model ran, from its `onAction` hook.
  func report(_ action: GroveKitAction, success: Bool) {
    if let action = MacTelemetryEvent.GitAction(action) { track(action, success: success) }
  }

  func undoLast(redo: Bool) async {
    do {
      if redo { try await undo.redo() } else { try await undo.undo() }
      track(redo ? .redo : .undo, success: true)
    } catch {
      undo.reportError(error, redo: redo)
      track(redo ? .redo : .undo, success: false)
    }
    await refreshAll()
  }
}

/// The workspace as RefActions and the dialogs reach the host: a failure also lands in the banner with its fixes.
@MainActor
struct BannerGitHost: GitHostSending {
  let workspace: GitWorkspace

  func send<C: RemoteCommand>(
    _ command: sending C.Type, _ params: C.Params, label: String, track: MacTelemetryEvent.GitAction?
  ) async throws -> C.Result {
    try await workspace.sendShowingFailure(command, params, label: label, track: track)
  }

  func runLocally(label: String, track: MacTelemetryEvent.GitAction?, _ work: () async throws -> Void) async throws {
    do {
      try await workspace.runLocally(label: label, track: track, work)
    } catch {
      workspace.showFailure(GitFailure.classify(error.localizedDescription, operation: track?.rawValue))
      throw error
    }
  }

  func track(_ action: MacTelemetryEvent.GitAction, success: Bool) {
    workspace.track(action, success: success)
  }

  func willPush(_ command: GitCommand) {
    workspace.willPush(command)
  }
}
