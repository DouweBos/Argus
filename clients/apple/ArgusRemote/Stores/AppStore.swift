import ArgusAuth
import ArgusUI
import Foundation
import Observation

/// The phone's shell around the shared `HostStore`: the paired computers,
/// endpoint racing, push registration and phone-only preferences.
///
/// Several computers can be paired; exactly one is connected at a time. Each
/// connect hands a fresh `GatewayBackend` to `host`, and switching computers
/// resets it so nothing from the previous one bleeds into the next.
@MainActor
@Observable
final class AppStore {
  // MARK: Identity and connection
  //
  // These are module-internal rather than `private(set)`: the store is split
  // across several files to stay readable, and Swift scopes `private(set)` to
  // one file. Views read them; only the store's own extensions write them.

  /// QR pairings, from the keystore.
  var pairedHosts: [DeviceIdentity] = [] {
    didSet { mirrorForShare() }
  }
  /// Hosts on the signed-in account, rebuilt from its verified log. Their
  /// grants live here only: the host re-states them on every connect.
  var accountHosts: [DeviceIdentity] = [] {
    didSet { mirrorForShare() }
  }
  /// Every computer this phone can reach, one row each.
  var hosts: [DeviceIdentity] { .merging(paired: pairedHosts, account: accountHosts) }
  var activeHostId: String? {
    didSet { mirrorForShare() }
  }
  var identity: DeviceIdentity?
  /// False until the stored pairings have been read back from the keychain.
  var loaded = false
  var deviceName: String = UIDeviceName.current
  var themePreference: ThemePreference = .system {
    didSet { mirrorForShare() }
  }
  var colorTheme: ColorTheme = .muted {
    didSet { mirrorForShare() }
  }
  /// Opens Read calls that returned an image, so screenshots show without a tap.
  var autoExpandImageReads = false
  /// The mode new agents started from this phone begin in; nil leaves it to
  /// the computer, as the desktop's own default does for its agents.
  var defaultPermissionMode: RemotePermissionMode? {
    didSet { mirrorForShare() }
  }
  /// Failures shown this launch, newest first — the phone's `/notifications`.
  let notifications = NotificationsLog()
  /// Mirrored from `Telemetry` so the Settings toggle has something to bind to.
  var telemetryMode: TelemetryMode = .presence
  var pushState: PushState = .off
  var pushEnabled = true
  /// Running agents on the Lock Screen and in the Dynamic Island.
  var liveActivitiesEnabled = true
  /// Alert categories this phone wants; both on until turned off.
  var alertNeedsYou = true
  var alertFinished = true
  var alertTeammate = true

  /// The connected computer's data and actions.
  let host = HostStore()
  /// The Argus account: sign-in, and the computers on it.
  let account: AccountStore

  // MARK: Collaborators

  let keystore = Keystore()
  let preferences = Preferences()
  let pendingDecisions = PendingDecisionStore()
  let agentHosts = AgentHostIndex()

  /// The one launch-time load, shared by the UI and an intent run in the background.
  @ObservationIgnored private var started: Task<Void, Never>?
  /// Bumped on every connect so a probe that finishes after the user switched
  /// computers can't clobber the newer connection.
  private var connectGeneration = 0
  /// Methods the connected computer turned out too old for, counted once each.
  private var unsupportedSeen: Set<String> = []
  /// Keeps the connection on the best route that works; see `RouteSupervisor`.
  @ObservationIgnored private var routes: RouteSupervisor!
  /// The last snapshot handed to the share extension, and the write in flight.
  @ObservationIgnored private var mirroredShare: ShareSnapshot?
  @ObservationIgnored private var shareMirror: Task<Void, Never>?

  init() {
    let prefs = Preferences()
    account = AccountStore(
      auth: AccountAuth(), deviceKind: "ios", deviceName: { UIDeviceName.stored(prefs) })
    host.hooks = HostStoreHooks(
      track: { Telemetry.capture(TelemetryEvent($0)) },
      errorReported: { [weak self] error, scope in
        let unsupported = HostStore.unsupportedMethod(error)
        self?.notifications.push(
          unsupported == nil ? .error : .warning, HostStore.describe(error), source: scope)
        // Version skew, not a bug: count it once per method rather than report it.
        if let method = unsupported {
          if self?.unsupportedSeen.insert(method).inserted == true {
            Telemetry.capture(.hostFeatureUnsupported(method: method))
          }
          return
        }
        Telemetry.capture(.appError(scope: scope, message: HostStore.describe(error)))
        Telemetry.captureException(error, source: "app_error", extra: ["scope": scope])
      },
      notify: { NotificationPresenter.present($0) },
      agentsSeen: { [weak self] agentIds in
        guard let self, let hostId = self.activeHostId else { return }
        self.agentHosts.remember(agentIds: agentIds, hostId: hostId)
      },
      endpointsChanged: { [weak self] endpoints in
        Task { await self?.endpointsChanged(endpoints) }
      },
      decisionUndelivered: { [weak self] agentId, toolUseId, decision in
        self?.queueOfflineDecision(agentId: agentId, toolUseId: toolUseId, decision: decision)
      })
    host.hooks.connectionChanged = { [weak self] state in
      guard state == .ready || state == .offline else { return }
      self?.routes.connectionChanged(up: state == .ready)
    }
    routes = RouteSupervisor(
      hooks: .init(
        identity: { [weak self] in self?.currentIdentity },
        busy: { [weak self] in self?.host.hasConnectionBoundWork ?? false },
        adopt: { [weak self] attempt, upgrade in await self?.adoptRoute(attempt, upgrade: upgrade) ?? false }))
  }

  // MARK: Lifecycle

  /// Idempotent: the unlocked UI and a Siri or Shortcuts run may both ask.
  func initialize() async {
    if started == nil { started = Task { await load() } }
    await started?.value
  }

  private func load() async {
    telemetryMode = Telemetry.currentMode
    pushEnabled = preferences.string(PreferenceKey.pushEnabled) != "off"
    liveActivitiesEnabled = preferences.string(PreferenceKey.liveActivities) != "off"
    alertNeedsYou = preferences.string(PreferenceKey.alertNeedsYou) != "off"
    alertFinished = preferences.string(PreferenceKey.alertFinished) != "off"
    alertTeammate = preferences.string(PreferenceKey.alertTeammate) != "off"
    deviceName = UIDeviceName.stored(preferences)
    themePreference =
      ThemePreference(rawValue: preferences.string(PreferenceKey.theme) ?? "") ?? .system
    colorTheme = .sanitize(preferences.string(PreferenceKey.colorTheme))
    autoExpandImageReads = preferences.string(PreferenceKey.autoExpandImageReads) == "on"
    defaultPermissionMode = preferences.string(PreferenceKey.defaultPermissionMode)
      .flatMap(RemotePermissionMode.init(rawValue:))

    let stored = await keystore.load()
    pairedHosts = stored.hosts
    activeHostId = stored.activeId
    loaded = true
    mirrorForShare()
    reportShares()
    // Set here, renamed from the account list, or renamed from another device.
    account.onNameChanged = { [weak self] name in self?.applyDeviceName(name) }
    // An account host connects once the account's log has listed it.
    Task { await startAccount() }

    if let activeId = stored.activeId,
      let identity = stored.hosts.first(where: { $0.deviceId == activeId })
    {
      await connect(to: identity)
    }
  }

  /// Connect to a paired computer, dropping the previous one's data.
  ///
  /// Selecting the computer we are already on is a no-op. Leaving a session
  /// and re-entering it from the home screen is the common case, and tearing
  /// down a working connection to race every endpoint again is both slow and
  /// visible. A dropped connection still re-races, because the tap is then
  /// the user asking us to try again.
  func selectHost(_ deviceId: String) async {
    guard let identity = hosts.first(where: { $0.deviceId == deviceId }) else { return }
    if deviceId == activeHostId, host.liveBackend != nil, host.connection != .offline { return }
    Telemetry.capture(.hostSwitched(hostCount: hosts.count))

    // Adopt the target before any awaiting, so a screen pushed on the same
    // tap can name it and show its own connecting state instead of "Argus".
    self.identity = identity
    self.activeHostId = deviceId
    host.capabilities = identity.capabilities

    await disconnect()
    clearHostData()
    _ = await keystore.setActive(deviceId)
    await connect(to: identity)
  }

  func pairCompleted(_ identity: DeviceIdentity) async {
    Telemetry.capture(
      .paired(
        endpointKind: identity.endpoints?.first?.kind.rawValue ?? "unknown",
        hasControl: identity.capabilities.contains("control")))
    await disconnect()
    clearHostData()
    let state = await keystore.add(identity)
    pairedHosts = state.hosts
    activeHostId = state.activeId
    await connect(to: identity)
  }

  func renameHost(_ deviceId: String, to name: String) async {
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    let state = await keystore.update(deviceId: deviceId) { $0.hostName = trimmed }
    pairedHosts = state.hosts
    if identity?.deviceId == deviceId { identity?.hostName = trimmed }
  }

  func unpairHost(_ deviceId: String) async {
    if activeHostId == deviceId {
      // Best-effort: the computer should stop pushing to a phone that just
      // dropped its key, but an offline unpair must still succeed locally.
      _ = try? await host.liveBackend?.request(
        .deviceUnregisterPush, EmptyParams(), as: IgnoredResult.self)
      await disconnect()
      clearHostData()
    }
    agentHosts.forget(hostId: deviceId)
    SessionSpotlight.forget(hostId: deviceId)
    forgetOffline(hostId: deviceId)
    let state = await keystore.remove(deviceId: deviceId)
    pairedHosts = state.hosts
    activeHostId = state.activeId
    identity = nil
    host.capabilities = []
  }

  /// Which computer owns a given agent — a push carries only an agent id.
  func hostId(forAgent agentId: String) -> String? {
    agentHosts.host(forAgent: agentId)
  }

  func connect(to identity: DeviceIdentity) async {
    self.identity = identity
    host.capabilities = identity.capabilities
    connectGeneration += 1
    let generation = connectGeneration
    host.beginConnecting()
    routes.suspend()
    // Whatever was saved shows while the connection is raced, and if it never comes.
    await host.openOffline(
      saved: SavedAnswers.forHost(identity.deviceId), outbox: Outbox.forHost(identity.deviceId))
    guard generation == connectGeneration else { return }

    do {
      let attempt = try await EndpointRacer.connectBest(identity: identity)
      // The user may have switched computers while we were probing.
      guard generation == connectGeneration else {
        await attempt.transport.disconnect()
        return
      }
      if identity.isAccountHost { account.setConnectionFailing(false) }
      let backend = GatewayBackend(transport: attempt.transport)
      await host.attach(backend)
      routes.connected(via: attempt.endpoint)
      await onReady(backend, identity: identity, winningURL: attempt.url)
    } catch {
      guard generation == connectGeneration else { return }
      host.connectFailed("Couldn't reach this computer on any known address.")
      // Re-raced on the next network change or recheck.
      routes.connected(via: nil)
      // Its tunnel may have moved: watch the directory for the new address.
      if identity.isAccountHost { account.setConnectionFailing(true) }
    }
  }

  func disconnect() async {
    routes.suspend()
    await host.detach()
  }

  /// The active computer with its latest synced addresses.
  private var currentIdentity: DeviceIdentity? {
    guard let id = identity?.deviceId, activeHostId == id else { return nil }
    return hosts.first { $0.deviceId == id } ?? identity
  }

  /// Back in the foreground: the network may well have changed while away.
  func recheckRoutes() {
    routes.recheck()
    // A socket that died while suspended still reads as ready until something fails on it.
    if let gateway = host.liveBackend as? GatewayBackend {
      Task { await gateway.transport.checkAlive() }
    }
  }

  /// A route won a preflight: a better one under a live connection, or any
  /// one at all while the connection is down. The new backend goes in before
  /// the old one is closed.
  private func adoptRoute(_ attempt: EndpointRacer.Attempt, upgrade: Bool) async -> Bool {
    guard let identity = currentIdentity else { return false }
    let backend = GatewayBackend(transport: attempt.transport)
    if identity.isAccountHost { account.setConnectionFailing(false) }
    guard host.liveBackend != nil else {
      // The connect that failed, reaching it now: the full post-connect run.
      connectGeneration += 1
      await host.attach(backend)
      await onReady(backend, identity: identity, winningURL: attempt.url)
      return true
    }
    if upgrade, let from = routes.route?.kind {
      Telemetry.capture(.routeUpgraded(from: from, to: attempt.endpoint.kind))
    }
    await host.swapBackend(backend)
    // A re-race follows a dropped connection: answers queued while it was down go now.
    if !upgrade { await flushPendingDecisions(backend) }
    await updateHost(identity.deviceId) { $0.url = attempt.url }
    return true
  }

  /// Everything a fresh connection has to settle before the UI is trustworthy.
  private func onReady(_ backend: GatewayBackend, identity: DeviceIdentity, winningURL: String)
    async
  {
    struct RenameParams: Encodable { let name: String }
    struct CapabilitiesResult: Decodable { let capabilities: [String] }
    struct EndpointsResult: Decodable { let endpoints: [RemoteEndpoint] }

    _ = try? await backend.request(
      .deviceRename, RenameParams(name: deviceName), as: IgnoredResult.self)

    // Grants may have changed while this phone was away.
    if let result = try? await backend.request(
      .deviceCapabilities, EmptyParams(), as: CapabilitiesResult.self)
    {
      host.capabilities = result.capabilities
      await updateHost(identity.deviceId) { $0.capabilities = result.capabilities }
    }

    await registerPush(backend)
    await syncAlertCategories(backend)
    await flushPendingDecisions(backend)
    await AgentActivities.shared.sync(self, connected: true)
    await account.sync(over: .backend(backend))

    // Re-sync addresses so a phone paired over Wi-Fi learns the tunnels, without
    // forgetting one that just isn't up right now.
    if let result = try? await backend.request(
      .hostEndpoints, EmptyParams(), as: EndpointsResult.self)
    {
      await updateHost(identity.deviceId) {
        $0.endpoints = DeviceIdentity.mergedEndpoints(known: $0.endpoints, live: result.endpoints)
        $0.url = winningURL
      }
      self.identity = hosts.first { $0.deviceId == identity.deviceId } ?? self.identity
    }
  }

  /// A computer this phone can no longer reach keeps nothing of it here.
  func forgetOffline(hostId: String) {
    SavedAnswers.remove(hostId: hostId)
    Outbox.remove(hostId: hostId)
  }

  func clearHostData() {
    host.reset()
    pushState = .off
  }

  private func endpointsChanged(_ endpoints: [RemoteEndpoint]) async {
    guard let deviceId = identity?.deviceId else { return }
    await updateHost(deviceId) {
      $0.endpoints = DeviceIdentity.mergedEndpoints(known: $0.endpoints, live: endpoints)
    }
  }

  // MARK: Preferences

  func setTelemetryMode(_ mode: TelemetryMode) {
    telemetryMode = mode
    Telemetry.setMode(mode)
  }

  func setThemePreference(_ preference: ThemePreference) {
    guard preference != themePreference else { return }
    themePreference = preference
    preferences.set(preference.rawValue, for: PreferenceKey.theme)
    Telemetry.capture(.appearanceChanged(appearance: preference.rawValue))
  }

  func setColorTheme(_ theme: ColorTheme) {
    guard theme != colorTheme else { return }
    colorTheme = theme
    preferences.set(theme.rawValue, for: PreferenceKey.colorTheme)
    Telemetry.capture(.colorThemeChanged(theme: theme.rawValue))
  }

  func setAutoExpandImageReads(_ enabled: Bool) {
    autoExpandImageReads = enabled
    preferences.set(enabled ? "on" : "off", for: PreferenceKey.autoExpandImageReads)
    Telemetry.capture(.settingChanged(setting: .autoExpandImageReads, enabled: enabled))
  }

  func setDefaultPermissionMode(_ mode: RemotePermissionMode?) {
    defaultPermissionMode = mode
    preferences.set(mode?.rawValue, for: PreferenceKey.defaultPermissionMode)
    Telemetry.capture(.defaultChanged(setting: .permissionMode, value: mode?.rawValue ?? "computer"))
  }

  // MARK: Share extension

  /// Hands the share extension the computers it may reach, in write order.
  private func mirrorForShare() {
    // Before the keychain is read, an empty list would wipe the last snapshot.
    guard loaded else { return }
    let snapshot = ShareSnapshot(
      hosts: hosts, activeId: activeHostId, defaultPermissionMode: defaultPermissionMode?.rawValue,
      theme: themePreference.rawValue, colorTheme: colorTheme.rawValue)
    guard snapshot != mirroredShare else { return }
    mirroredShare = snapshot
    let previous = shareMirror
    shareMirror = Task {
      await previous?.value
      await ShareHandoff().saveSnapshot(snapshot)
    }
  }

  /// Shares that ended since the app last looked; the extension can't send telemetry itself.
  func reportShares() {
    for outcome in ShareHandoff().drainOutcomes() {
      Telemetry.capture(
        .shareFinished(
          outcome: outcome.result.rawValue, hasImages: outcome.hasImages, hasLink: outcome.hasLink,
          hasText: outcome.hasText, workspace: outcome.workspace ?? "none"))
    }
  }
}
