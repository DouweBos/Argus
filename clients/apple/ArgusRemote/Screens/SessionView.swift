import ArgusUI
import SwiftUI

/// One session, as the Mac shows it: its agents as tabs over the one in front,
/// and everything else about the session in a details sheet.
struct SessionView: View {
  @Environment(\.theme) private var theme
  @Environment(AppStore.self) private var app
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router

  /// Nil when opened on an agent whose session isn't known yet.
  let sessionId: String?
  let label: String
  var repoRoot: String?
  /// The agent to put in front first.
  var agentId: String?

  /// The tab picked, or the agent this screen was opened on; on the router so a
  /// rotation or resize, which rebuilds this screen, keeps it.
  private var focused: String? {
    get { router.focusedAgents.front(sessionId: resolvedSessionId, agentId: agentId) }
    nonmutating set { router.focusedAgents.pick(newValue, sessionId: resolvedSessionId, agentId: agentId) }
  }
  @State private var showingDetails = false
  @State private var width: CGFloat = 0
  /// What the chat keeps when the side panel is open beside it.
  static let minChatWidth: CGFloat = 380
  /// Tabs this screen has shown; one that stops stays until closed or the screen is left, as on the Mac.
  @State private var shown: [String] = []
  @State private var closed: Set<String> = []
  /// The agent whose shut-down is being confirmed.
  @State private var stopping: String?
  @State private var continueError: String?
  @State private var moveError: String?
  @State private var sharing: ChatShareTarget?

  private var resolvedSessionId: String? { sessionId ?? agentId.flatMap { host.statusByAgent[$0]?.sessionId } }
  private var session: RemoteSession? { resolvedSessionId.flatMap(host.session(id:)) }
  private var resolvedRepoRoot: String? { session?.repoRoot ?? repoRoot }

  /// Its live agents, oldest first; the one this screen was opened on, and any
  /// it has shown, stay once they stop, so a transcript doesn't vanish underfoot.
  private var agents: [RemoteAgentStatus] {
    guard let id = resolvedSessionId, let root = resolvedRepoRoot else { return [] }
    return AgentOrder.sessionTabs(
      listed: host.agents(inSessionId: id, repoRoot: root),
      // The tab picked too, live, so a fork or resume opened here shows before the list has it.
      kept: ([agentId] + shown + [focused.flatMap { host.isGone($0) ? nil : $0 }])
        .compactMap { $0 }.filter { !closed.contains($0) },
      status: { host.statusByAgent[$0] }, isGone: host.isGone)
  }

  /// The tab picked, else the one it opened on, else whatever wants you most.
  private var focusedAgentId: String? {
    let ids = agents.map(\.agentId)
    if let focused, ids.contains(focused) { return focused }
    if let agentId, ids.isEmpty || ids.contains(agentId) { return agentId }
    return AgentOrder.byActivity(agents).first?.agentId
  }

  private var focusedAgent: RemoteAgentStatus? {
    focusedAgentId.flatMap { id in agents.first { $0.agentId == id } ?? host.statusByAgent[id] }
  }

  private var sessionTitle: String { session.map(SessionActivity.title) ?? label }

  /// The draft tab's id in the strip; never an agent's.
  private static let draftTab = "new-agent"

  /// A "New agent" tab is open, as after the Mac's `+`.
  private var drafting: Bool {
    guard canStart, let id = resolvedSessionId else { return false }
    return router.newAgentDrafts.contains(id)
  }

  /// No agent to show: the start composer takes the screen, as the Mac's `SessionStartPane`.
  private var showsStart: Bool { canStart && (drafting || focusedAgentId == nil) }

  /// The strip shows once there's something to switch between, or a `+` to add to it.
  private var showsTabs: Bool { agents.count > 1 || (!agents.isEmpty && canStart) }

  /// The agent in front, else the session; the line under it says where.
  private var title: String {
    if drafting { return "New agent" }
    if let focusedAgent { return Labels.agentName(focusedAgent, among: agents) }
    return focusedAgentId == nil ? sessionTitle : label
  }

  private var subtitle: String? {
    let parts = focusedAgentId == nil || drafting
      ? [session.flatMap(SessionActivity.subtitle)]
      : [sessionTitle, session.flatMap(SessionActivity.subtitle)]
    let line = parts.compactMap { $0 }.filter { !$0.isEmpty && $0 != title }.joined(separator: " · ")
    return line.isEmpty ? nil : line
  }

  var body: some View {
    HStack(spacing: 0) {
      VStack(spacing: 0) {
        if showsTabs { tabBar }
        if let session, PausedSessionCard.shows(session), focusedAgentId != nil {
          PausedSessionCard(session: session).padding(theme.space)
        }
        // A failed setup with no agent to show takes the whole screen, as on the Mac.
        if let session, !session.isUnavailable,
          session.status == .error ? focusedAgentId != nil : session.setupPending == true
        {
          setupBanner(session)
        }
        content
      }
      // Only where there is room beside the chat; a phone keeps the details sheet.
      if router.isSplit, router.panelOpen, let session {
        SidePanelColumn(session: session, maxWidth: width - Self.minChatWidth)
          .transition(.move(edge: .trailing))
      }
    }
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .animation(.snappy(duration: 0.25), value: router.panelOpen)
    .background(theme.bg.ignoresSafeArea())
    .navigationTitle(title)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { toolbar }
    // The composer needs the room, and a conversation is a place you leave by going back.
    .toolbar(.hidden, for: .tabBar)
    // A sheet on a phone; on iPad the details are the side panel's first tab.
    .sheet(isPresented: $showingDetails) { details }
    // Pinned once shown, so the panel's MCP row and a rebuilt screen agree on the agent in front.
    .onChange(of: focusedAgentId, initial: true) { pinFocus() }
    .onChange(of: resolvedSessionId) { pinFocus() }
    .onAppear {
      // Back on screen after another one picked: keep that pick rather than this screen's fallback.
      if let sid = resolvedSessionId, router.focusedAgents[session: sid] == nil { pinFocus() }
    }
    .onChange(of: agents.map(\.agentId), initial: true) { _, ids in
      let new = ids.filter { !shown.contains($0) && !closed.contains($0) }
      if !new.isEmpty { shown += new }
    }
    .environment(\.openContinuedAgent, OpenContinuedAgentAction { focus($0) })
    .alert(
      "Couldn't continue the chat", isPresented: Binding(get: { continueError != nil }, set: { if !$0 { continueError = nil } })
    ) {
      Button("OK", role: .cancel) { continueError = nil }
    } message: {
      Text(continueError ?? "")
    }
    .chatSharing($sharing)
    .alert(
      "Couldn't move the chat", isPresented: Binding(get: { moveError != nil }, set: { if !$0 { moveError = nil } })
    ) {
      Button("OK", role: .cancel) { moveError = nil }
    } message: {
      Text(moveError ?? "")
    }
    .confirmationDialog(
      "Shut down this agent?", isPresented: Binding(get: { stopping != nil }, set: { if !$0 { stopping = nil } }),
      titleVisibility: .visible
    ) {
      Button("Shut down", role: .destructive) { if let stopping { stop(stopping) } }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text(
        agents.first { $0.agentId == stopping }?.status == .running
          ? "It stops mid-turn and anything still queued for it is discarded."
          : "Its process ends and anything still queued for it is discarded.")
    }
    .task(id: resolvedSessionId) {
      guard let id = resolvedSessionId else { return }
      // No project lists an automation run's session; opened straight from its agent, fetch it.
      if host.session(id: id) == nil { await host.adoptSession(id: id) }
      if let root = resolvedRepoRoot { await host.loadAgents(repoRoot: root) }
    }
    .liveRefresh(enabled: host.connection == .ready && resolvedRepoRoot != nil) {
      guard let root = resolvedRepoRoot else { return }
      await host.loadAgents(repoRoot: root)
      await host.loadSessions(repoRoot: root)
    }
  }

  // MARK: Tabs and content

  private var tabBar: some View {
    ScrollViewReader { proxy in
      tabStrip
        // A tab opened from elsewhere (a fork, a resume) can land off the edge.
        .onChange(of: selectedTab, initial: true) { _, id in
          guard let id else { return }
          withAnimation(.snappy) { proxy.scrollTo(id, anchor: .center) }
        }
        // Or as the side panel opens beside it and the strip narrows.
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { _ in
          guard let id = selectedTab else { return }
          // Once the panel's slide-in settles; a scroll asked for mid-resize is dropped.
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            withAnimation(.snappy) { proxy.scrollTo(id, anchor: .center) }
          }
        }
    }
  }

  private var tabStrip: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      PillTabBar(
        tabs: agents.map { agent in
          PillTab(
            id: agent.agentId, title: Labels.agentName(agent, among: agents),
            symbol: agent.tabSymbol, indicator: agent.awaiting != nil)
        } + (drafting ? [PillTab(id: Self.draftTab, title: "New agent", symbol: Icon.plus)] : []),
        selection: selectedTab, compact: true
      ) { picked in
        guard picked != selectedTab, picked != Self.draftTab else { return }
        setDrafting(false)
        focused = picked
        Telemetry.capture(.sessionUsed(action: .switchAgent))
      } trailing: {
        if canStart, !drafting {
          Button(action: startDraft) {
            Label("New agent", systemImage: Icon.plus).labelStyle(.iconOnly)
          }
          .id(Self.draftTab + "-add")
        }
      }
      .tabContextMenu { id in tabMenu(id) }
      .padding(.horizontal, theme.space)
      .padding(.vertical, 6)
    }
    .overlay(alignment: .bottom) { Rectangle().fill(theme.border).frame(height: 1) }
  }

  /// Pinned, the computer resumes the chat whenever Argus restarts.
  @ViewBuilder private func tabMenu(_ id: String) -> some View {
    if id == Self.draftTab {
      if !agents.isEmpty {
        Button("Close", systemImage: Icon.close) { setDrafting(false) }
      }
    } else {
      agentTabMenu(id)
    }
  }

  @ViewBuilder private func agentTabMenu(_ id: String) -> some View {
    if host.hasControl, host.canTogglePin(agentId: id) {
      let pinned = host.isPinned(agentId: id)
      Button(pinned ? "Unpin chat" : "Pin chat", systemImage: pinned ? Icon.pinSlash : Icon.pin) {
        Task { await host.setPinned(agentId: id, pinned: !pinned) }
      }
    }
    if !host.isGone(id) {
      ContinueOnMenu(agentId: id) { focus($0) } onError: { continueError = $0 }
      MoveToMenu(agentId: id) { moved($0) } onError: { moveError = $0 }
    }
    Button("Share chat", systemImage: Icon.share) { sharing = .agent(id) }
    if host.isGone(id) {
      if id != agentId || agents.count > 1 {
        Button("Close tab", systemImage: Icon.close) { closeTab(id) }
      }
    } else if host.hasControl {
      Divider()
      Button("Shut down", systemImage: Icon.stop, role: .destructive) { stopping = id }
    }
  }

  private var selectedTab: String? { drafting ? Self.draftTab : focusedAgentId }

  @ViewBuilder private var content: some View {
    if drafting, let session {
      startPane(session)
    } else if let id = focusedAgentId {
      AgentView(agentId: id, label: title).id(id)
    } else if let session, PausedSessionCard.shows(session), session.status != .initializing {
      centered { PausedSessionCard(session: session).frame(maxWidth: 520) }
    } else if let session, session.status == .initializing {
      centered { SetupProgressCard(session: session) }
    } else if let session, session.status == .deleting {
      setupProgress(session)
    } else if let session, session.status == .error, !session.isUnavailable {
      centered { SetupFailedRow(session: session).frame(maxWidth: .infinity, alignment: .leading).card() }
    } else if showsStart, let session {
      startPane(session)
    } else {
      EmptyState(
        icon: Icon.agent, title: "No agents",
        body: "Agents started in this session from Argus on your computer appear here.")
    }
  }

  /// "What should we build in <project>?" over the composer, starting where the project's default says.
  private func startPane(_ session: RemoteSession) -> some View {
    let openedOn = StartWorkspace.defaultKind(for: session)
    return AgentStartPane(
      repoRoot: session.isOutsideProjects ? nil : session.repoRoot, sessionId: session.id, workspace: openedOn,
      defaultMode: app.defaultPermissionMode, onAffordance: { Telemetry.capture(.composerInput($0)) }
    ) { outcome, sent in
      Telemetry.capture(.agentStartSubmitted(sent, openedOn: openedOn))
      setDrafting(false)
      // A new worktree is another session; open it rather than a tab here.
      if case .agent(let agent) = outcome, agent.sessionId == session.id {
        focus(agent)
      } else {
        router.push(Route(outcome))
      }
    }
    .id("start:\(session.id):\(openedOn.rawValue)")
  }

  private var canStart: Bool {
    guard let session else { return false }
    return host.hasControl && session.status == .ready && !session.isUnavailable
  }

  private func setupBanner(_ session: RemoteSession) -> some View {
    Group {
      if session.status == .error { SetupFailedRow(session: session) } else { SetupPendingRow(session: session) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .card()
    .padding(theme.space)
  }

  /// The Mac's setup cards: a readable width, in the middle of the screen.
  private func centered(@ViewBuilder _ card: () -> some View) -> some View {
    card()
      .frame(maxWidth: 520)
      .padding(theme.space)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  /// A bar while the computer removes the session; a spinner until there is a count.
  private func setupProgress(_ session: RemoteSession) -> some View {
    SessionDeletingView(progress: session.progress)
      .padding(theme.space)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  // MARK: Toolbar

  @ToolbarContentBuilder private var toolbar: some ToolbarContent {
    ToolbarItem(placement: .principal) {
      VStack(spacing: 0) {
        Text(title).font(.scaled(.subheadline).weight(.semibold)).lineLimit(1)
        if let subtitle {
          Text(subtitle).font(.scaled(.caption)).foregroundStyle(theme.textSecondary).lineLimit(1)
        }
      }
      .accessibilityElement(children: .combine)
    }
    ToolbarItemGroup(placement: .topBarTrailing) {
      if session != nil, router.isSplit {
        IconBtn(
          systemName: Icon.sidePanel, label: router.panelOpen ? "Hide side panel" : "Show side panel"
        ) { togglePanel() }
      } else if session != nil {
        IconBtn(systemName: Icon.details, label: "Session details") {
          showingDetails.toggle()
          if showingDetails { Telemetry.capture(.sessionUsed(action: .openDetails)) }
        }
      }
    }
  }

  @ViewBuilder private var details: some View {
    if let session {
      NavigationStack {
        SessionDetailsView(
          session: session, agentId: focusedAgentId,
          open: open, newAgent: startDraft,
          deleted: {
            showingDetails = false
            router.pop()
          }
        )
        .toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("Done") { showingDetails = false } }
        }
      }
      .presentationDetents([.medium, .large])
    }
  }

  // MARK: Actions

  /// The Mac's `+`: a "New agent" tab in front, its composer ready.
  private func startDraft() {
    showingDetails = false
    setDrafting(true)
    Telemetry.capture(.sessionUsed(action: .newAgentTab))
  }

  private func setDrafting(_ on: Bool) {
    guard let id = resolvedSessionId, router.newAgentDrafts.contains(id) != on else { return }
    if on { router.newAgentDrafts.insert(id) } else { router.newAgentDrafts.remove(id) }
  }

  /// The top of the stack on show; a copy left in another tab or under a push must not file its pick,
  /// and a tab switch with a push lands before the old copy's `onDisappear`.
  private var isFront: Bool {
    switch router.frontRoute {
    case .agent(let id, _): sessionId == nil && id == agentId
    case .session(let id, _, _): agentId == nil && id == sessionId
    default: false
    }
  }

  /// Files the agent in front under its session, once that is known.
  private func pinFocus() {
    guard isFront, let sid = resolvedSessionId else { return }
    var next = router.focusedAgents
    next.pick(focusedAgentId, sessionId: sid, agentId: agentId)
    if next != router.focusedAgents { router.focusedAgents = next }
  }

  private func togglePanel() {
    router.panelOpen.toggle()
    Telemetry.capture(.sessionPanelUsed(action: router.panelOpen ? .open : .close, tab: router.panelTab))
  }

  private func open(_ route: Route) {
    showingDetails = false
    router.push(route)
  }

  /// Opens the session the chat moved to, on its new agent once there is one.
  private func moved(_ chat: HostStore.MovedChat) {
    showingDetails = false
    let session = host.session(id: chat.sessionId)
    if let agent = chat.agent { router.focusedAgents[session: chat.sessionId] = agent.agentId }
    router.push(
      .session(
        id: chat.sessionId, label: session.map(SessionActivity.title) ?? "Session",
        repoRoot: session?.repoRoot ?? resolvedRepoRoot ?? ""))
  }

  private func focus(_ agent: RemoteAgentStatus) {
    showingDetails = false
    focused = agent.agentId
    if let root = resolvedRepoRoot { Task { await host.loadAgents(repoRoot: root) } }
  }

  /// Stops an agent and brings it to the front; its tab stays, with Resume, until it's closed.
  private func stop(_ id: String) {
    focused = id
    Task { await host.stopAgent(agentId: id) }
  }

  /// Drops a stopped agent's tab; the one before it takes over, as on the Mac.
  private func closeTab(_ id: String) {
    let next = AgentOrder.neighbour(of: id, in: agents.map(\.agentId))
    closed.insert(id)
    focused = next
    Telemetry.capture(.sessionUsed(action: .closeAgentTab))
  }
}
