import ArgusUI
import CoreSpotlight
import LocalAuthentication
import SwiftUI

/// The app shell: a biometric gate, then one navigation stack.
///
/// The gate is opportunistic — a device with no biometrics enrolled is not
/// locked out of its own agents. Notification routing is wired up outside the
/// gate so a background Approve/Deny tap is never dropped.
struct RootView: View {
  @Environment(\.colorScheme) private var systemScheme
  @Environment(\.horizontalSizeClass) private var sizeClass
  @State private var app = AppRuntime.app
  @State private var router = Router()
  @State private var automations: AutomationsStore?
  @State private var teammates: TeammatesStore?
  @State private var blueprints: BlueprintsStore?
  @State private var proposals: ProposalsStore?
  @State private var pullRequests: PullRequestsStore?
  @State private var imageViewer = ImageViewerState()
  /// The assistant sheet's own, so a tapped image opens over the sheet, not behind it.
  @State private var assistantImageViewer = ImageViewerState()
  @State private var sidebar = SidebarFit.State(shown: true, autoHidden: false)
  @State private var splitWidth: CGFloat = 0

  @Environment(\.scenePhase) private var scenePhase
  @State private var askingConsent = false
  @State private var unlocked = false
  @State private var canAuthenticate = false
  @State private var biometryLabel: String?
  #if DEBUG
    @State private var devDriver: DevDriver?
  #endif
  /// A pill in chat opens its screen here, as the assistant's `navigate` would.
  private var openEntityLink: OpenEntityLinkAction {
    OpenEntityLinkAction { NotificationRouter.shared.openAssistantRoute($0.path, via: .chat) }
  }
  /// The widgets intro waits for the consent sheet, and never shows under the dev driver.
  private var introHeld: Bool {
    #if DEBUG
      askingConsent || devDriver != nil
    #else
      askingConsent
    #endif
  }
  private var theme: Theme {
    Theme.resolved(for: app.themePreference.colorScheme ?? systemScheme, colorTheme: app.colorTheme)
  }

  var body: some View {
    Group {
      if unlocked, let automations, let teammates, let blueprints, let proposals, let pullRequests {
        navigation
        // One presenter for the whole app, so any transcript image can open
        // without threading modal state through every view between.
        .overlay { ImageViewerOverlay { Telemetry.capture(.imageViewerUsed(action: $0)) } }
        // A device waiting to join the account is announced wherever the user is.
        .modifier(JoinRequestPrompt())
        .modifier(WidgetIntroPrompt(host: app.host, router: router, held: introHeld))
        .modifier(SpotlightIndexing())
        .projectIcons(from: app.host)
        .environment(app)
        .environment(app.host)
        .environment(\.autoExpandImageReads, app.autoExpandImageReads)
        .environment(\.messageSourceOpened) { Telemetry.capture(.messageSourceOpened(source: $0)) }
        .environment(\.openEntityLink, openEntityLink)
        .mentionableTeammates(from: teammates)
        .phoneReferenceCards(host: app.host, automations: automations, proposals: proposals, pullRequests: pullRequests)
        .environment(router)
        .environment(automations)
        .environment(teammates)
        .environment(blueprints)
        .environment(proposals)
        .environment(pullRequests)
        .environment(imageViewer)
        .tint(theme.accent)
      } else {
        LockScreen(
          biometryLabel: biometryLabel,
          canAuthenticate: canAuthenticate,
          onUnlock: authenticate)
      }
    }
    .environment(\.theme, theme)
    .tracksDynamicType()
    // Outside the gate, like a notification tap: a handoff that lands while
    // the app is locked is parked, not lost.
    .onContinueUserActivity(Handoff.activityType) { activity in
      guard let handoff = Handoff(userInfo: activity.userInfo) else { return }
      NotificationRouter.shared.open(handoff)
    }
    .onContinueUserActivity(CSSearchableItemActionType) { activity in
      guard let id = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
        let target = SessionSpotlight.location(forItem: id)
      else { return }
      NotificationRouter.shared.open(ArgusLocation(route: target.route, host: target.hostId), via: .spotlight)
    }
    .onOpenURL { url in
      let via = WidgetLink.source(of: url).map(TelemetryEvent.LinkSource.init) ?? .link
      if WidgetLink.isNewAgent(url) { return NotificationRouter.shared.openNewAgent(via: via) }
      // A custom widget's own web link (its PR list, its CI run) reaches the app first.
      if url.scheme == "https" || url.scheme == "http" { return UIApplication.shared.open(url) }
      guard let location = ArgusLocation(deepLink: url) else { return }
      NotificationRouter.shared.open(location, via: via)
    }
    .preferredColorScheme(app.themePreference.colorScheme)
    // Asked before pairing, so nothing is sent on a choice not yet made.
    .sheet(isPresented: $askingConsent) { TelemetryConsentSheet() }
    .sheet(isPresented: $router.assistantShown) {
      PhoneAssistantSheet { affordance in Telemetry.capture(.composerInput(affordance)) }
        .overlay { ImageViewerOverlay { Telemetry.capture(.imageViewerUsed(action: $0)) } }
        .projectIcons(from: app.host)
        .environment(app.host)
        .environment(assistantImageViewer)
        .environment(\.autoExpandImageReads, app.autoExpandImageReads)
        .environment(\.openEntityLink, openEntityLink)
        .environment(\.mentionableTeammates, teammates?.mentionTargets ?? [:])
        .environment(\.theme, theme)
    }
    // Sending is per-event, but the app going away is the last chance to get
    // the tail of them off the device.
    .onChange(of: scenePhase) { _, phase in
      if phase == .background { Telemetry.flush() }
      // Moved tunnels, new computers and reconnected drives, picked up on the way back in.
      if phase == .active {
        app.recheckRoutes()
        app.reportShares()
        Task { await app.account.refresh() }
        if app.host.connection == .ready {
          Task { await BackgroundRefresh.run { await app.host.refreshHeldLists() } }
        }
      }
    }
    .task { await bootstrap() }
    // Rotating an iPad, or resizing it in Split View, changes the column
    // count; carry the open destinations across rather than losing them.
    .onChange(of: sizeClass) { _, new in router.adopt(split: new == .regular) }
  }

  /// A tab bar on a phone, a system sidebar on an iPad — `sidebarAdaptable`
  /// is one hierarchy that presents itself correctly on both, so there is no
  /// separate split-view tree to keep in step.
  private var navigation: some View {
    Group {
      if sizeClass == .regular { columns } else { tabs }
    }
    // Stacked, unlike the pill below: it stays until signed back in or dismissed.
    .safeAreaInset(edge: .top, spacing: 0) { AccountRemovedNotice() }
    // Floated rather than stacked: a transient state should not resize the
    // whole layout on its way in and out.
    .overlay(alignment: .top) {
      if app.identity != nil, app.host.connection == .offline || app.host.savedAsOf != nil {
        reconnectingPill
          .transition(.move(edge: .top).combined(with: .opacity))
      }
    }
    .animation(.easeOut(duration: 0.25), value: app.host.connection)
    // Not while offline: the reconnecting pill already says that, and better.
    .overlay(alignment: .bottom) {
      if let error = app.host.lastError, app.host.connection != .offline {
        errorToast(error)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .animation(.easeOut(duration: 0.25), value: app.host.lastError)
    .pauseRefusalAlert(app.host)
    // A section's root is never pushed, so its screen view is sent here.
    .onChange(of: router.section, initial: true) { _, section in Telemetry.screen(section.root) }
    // The Inbox and Teammates badges and Home's "needs you" are read from any tab.
    .liveRefresh(enabled: app.identity != nil && app.host.connection == .ready, every: .seconds(60)) {
      await proposals?.refresh()
      await automations?.refresh()
      await teammates?.refresh()
    }
    // Blueprints live on the computer; another one has its own.
    .onChange(of: app.identity?.deviceId) {
      blueprints?.clear()
      teammates?.clear()
    }
    .modifier(WidgetSync(app: app, proposals: proposals))
    .modifier(LiveActivitySync(app: app))
    // Whether Linear is connected decides if Issues is listed at all.
    .task(id: app.host.connection == .ready) {
      guard app.host.connection == .ready else { return }
      await BackgroundRefresh.run { await app.host.loadIntegrations() }
    }
  }

  /// Every failed request already sets `lastError`; without this the app just
  /// appears to ignore the tap.
  private func errorToast(_ message: String) -> some View {
    Banner(text: message, tone: .danger)
      .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
      .shadow(color: .black.opacity(0.25), radius: 10, y: 3)
      .padding(.horizontal, 16)
      // The overlay sits over the whole TabView, so clear its floating bar.
      .padding(.bottom, sizeClass == .regular ? 12 : 64)
      .onTapGesture { app.host.clearError() }
      .task(id: message) {
        try? await Task.sleep(for: .seconds(6))
        app.host.clearError()
      }
      .accessibilityLabel(message)
  }

  /// Small, quiet, and out of the way — it retries on its own, so this is a
  /// status, not something to act on.
  private var reconnectingPill: some View {
    // What's on screen came from the phone's saved copy: say how old it is.
    TimelineView(.periodic(from: .now, by: 30)) { context in
      HStack(spacing: 7) {
        StatusDot(tone: .warning, pulse: true)
        Text(app.host.savedAsOf.map { Self.savedLabel($0, now: context.date) } ?? "Reconnecting")
          .font(.footnote.weight(.medium))
          .foregroundStyle(.secondary)
      }
    }
    .padding(.horizontal, 13)
    .padding(.vertical, 8)
    .background(.regularMaterial, in: Capsule())
    .overlay(Capsule().strokeBorder(theme.border, lineWidth: 0.5))
    .shadow(color: .black.opacity(0.25), radius: 10, y: 3)
    .padding(.top, 6)
    .accessibilityLabel(
      app.host.savedAsOf == nil
        ? "Reconnecting to \(app.identity?.label ?? "your computer")"
        : "Showing what was saved on this phone. Reconnecting to \(app.identity?.label ?? "your computer")")
    .onChange(of: app.host.savedAsOf == nil, initial: true) { _, live in
      guard !live, let savedAt = app.host.savedAsOf else { return }
      Telemetry.capture(.savedShown(age: Date().timeIntervalSince(savedAt)))
    }
  }

  static func savedLabel(_ savedAt: Date, now: Date) -> String {
    "Saved · \(Labels.timeAgo(savedAt.timeIntervalSince1970 * 1000, now: now))"
  }

  /// Sidebar beside detail. The sidebar lists sections, then each project's
  /// sessions, as the Mac's does — so the sessions beside the one you are
  /// reading stay a tap away.
  private var columns: some View {
    @Bindable var router = router
    return NavigationSplitView(columnVisibility: sidebarVisibility) {
      SessionSidebar()
        .navigationTitle("Argus")
        .navigationSplitViewColumnWidth(min: 240, ideal: Self.sidebarWidth, max: 380)
    } detail: {
      NavigationStack(path: Binding(get: { router.detailStack }, set: { router.setDetailStack($0) })) {
        DetailRoot()
          .navigationDestination(for: Route.self) { destination($0) }
      }
    }
    .navigationSplitViewStyle(.balanced)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
      splitWidth = width
      fitSidebar()
    }
    .onChange(of: router.panelBesideChat) { fitSidebar() }
  }

  /// The chat keeps its room beside the side panel: on an 11" iPad in portrait
  /// the sidebar gives way while the panel is open, as the Mac's does.
  private func fitSidebar() {
    let cramped =
      router.panelBesideChat
      && SidebarFit.panelCramped(
        width: splitWidth, sidebar: Self.sidebarWidth, panel: SidePanelColumn.widths.lowerBound,
        chat: SessionView.minChatWidth)
    let next = SidebarFit.fit(sidebar, cramped: cramped)
    if next != sidebar { withAnimation(.snappy(duration: 0.25)) { sidebar = next } }
  }

  private var sidebarVisibility: Binding<NavigationSplitViewVisibility> {
    Binding(
      get: { sidebar.shown ? .all : .detailOnly },
      set: { sidebar.shown = $0 != .detailOnly })
  }

  private static let sidebarWidth: CGFloat = 300

  private var tabs: some View {
    @Bindable var router = router
    return TabView(selection: $router.section) {
      ForEach(AppSection.tabs) { section in
        Tab(section.title, systemImage: section.symbol, value: section) {
          NavigationStack(path: pathBinding(section)) {
            Self.sectionRoot(section)
              .navigationDestination(for: Route.self) { destination($0) }
          }
        }
        .badge(badge(for: section))
      }
    }
  }

  /// What waits behind a tab: decisions, failures and reports on Inbox,
  /// unread teammate messages on Teammates, unseen notifications on More.
  private func badge(for section: AppSection) -> Int {
    switch section {
    case .inbox: inboxCount
    case .teammates: teammates?.unread.count ?? 0
    case .more: app.notifications.unseenCount
    default: 0
    }
  }

  private var inboxCount: Int {
    guard let proposals, let automations else { return 0 }
    return proposals.items(runs: automations.runs, sessionIds: []).actionCount
  }

  private func pathBinding(_ section: AppSection) -> Binding<[Route]> {
    Binding(
      get: { router.paths[section] ?? [] },
      set: { router.paths[section] = $0 })
  }

  /// A section's own screen, for a tab or the detail column's root.
  @ViewBuilder
  static func sectionRoot(_ section: AppSection) -> some View {
    switch section {
    case .home: ProjectsView()
    case .inbox: InboxView()
    case .agents: AllAgentsView()
    case .devices: DevicesView()
    case .teammates: TeammatesView()
    case .issues: IssuesView()
    case .pullRequests: PullRequestsView()
    case .blueprints: BlueprintsView()
    case .widgets: WidgetsView()
    case .skills: SkillsView()
    case .usage: PhoneUsageRoot()
    case .notifications: WarningsView()
    case .settings: SettingsView()
    case .more: MoreView()
    }
  }

  private func destination(_ route: Route) -> some View { RouteScreen(route: route) }

  private func bootstrap() async {
    askingConsent = !Telemetry.hasAnsweredConsent
    #if DEBUG
      if devDriver == nil { devDriver = DevDriver.startIfConfigured(app: app, router: router) }
      if devDriver != nil { askingConsent = false }
    #endif
    if automations == nil { automations = AutomationsStore(host: app.host) }
    if teammates == nil { teammates = TeammatesStore(host: app.host) }
    if blueprints == nil { blueprints = BlueprintsStore(host: app.host) }
    if proposals == nil { proposals = ProposalsStore(host: app.host) }
    if pullRequests == nil { pullRequests = PullRequestsStore(host: app.host) }
    router.sessionOfAgent = { [host = app.host] in host.statusByAgent[$0]?.sessionId }
    router.adopt(split: sizeClass == .regular)
    NotificationRouter.shared.configure(app: app, router: router)
    await NotificationRouter.shared.registerCategories()

    let context = LAContext()
    var error: NSError?
    let available = context.canEvaluatePolicy(
      .deviceOwnerAuthenticationWithBiometrics, error: &error)
    guard available else {
      // No hardware or nothing enrolled: the lock is opportunistic, not a
      // second password the user never set.
      unlocked = true
      await app.initialize()
      NotificationRouter.shared.unlocked()
      return
    }
    biometryLabel = switch context.biometryType {
    case .faceID: "Face ID"
    case .touchID: "Touch ID"
    case .opticID: "Optic ID"
    default: "biometrics"
    }
    canAuthenticate = true
  }

  private func authenticate() {
    Task {
      let context = LAContext()
      let ok = (try? await context.evaluatePolicy(
        .deviceOwnerAuthenticationWithBiometrics,
        localizedReason: "Unlock Argus")) ?? false
      guard ok else { return }
      unlocked = true
      await app.initialize()
      NotificationRouter.shared.unlocked()
    }
  }
}

/// The detail column's root.
///
private struct DetailRootKey: Hashable {
  var section: AppSection
  var project: ProjectRef?
  var selection: SidebarItem?
}

/// Deliberately its own view: the stack's root identity is this type, so
/// changing section re-renders it instead of re-creating the stack and
/// dropping whatever was pushed.
private struct DetailRoot: View {
  @Environment(Router.self) private var router

  var body: some View {
    Group {
      if let project = router.detailProject {
        ProjectView(repoRoot: project.repoRoot, name: project.name)
      } else {
        RootView.sectionRoot(router.section)
      }
    }
    .task(id: DetailRootKey(section: router.section, project: router.detailProject, selection: router.sidebarSelection)) {
      guard let route = router.pendingDetail, router.detailStack.isEmpty else { return }
      router.pendingDetail = nil
      router.detailStack = [route]
    }
  }
}
