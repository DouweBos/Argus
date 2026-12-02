import ArgusUI
import SwiftUI

/// Talking to a teammate: its one chat, like a DM. Slack, Linear, handoff and
/// earlier chats are in the Threads sheet and open on a screen of their own.
///
/// Opening a chat wakes its agent, which needs control. A monitor device gets
/// a read-only transcript.
struct TeammateView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store

  let teammateId: String
  /// Nil, or the main chat's id, is the main chat; any other is a side thread.
  let threadId: String?

  @State private var opened: ArgusProtocol.OpenedTeammateThread?
  @State private var opening = false
  @State private var openFailed = false
  @State private var resuming = false
  @State private var viewingToken: Int?
  @State private var showingThreads = false

  private var teammate: TeammatesStore.Teammate? { store.teammate(teammateId) }
  private var mainThread: TeammatesStore.Thread? { store.mainThread(teammateId: teammateId) }
  private var sideThreads: [TeammatesStore.Thread] { store.sideThreads(teammateId: teammateId) }
  private var sideId: String? { threadId == mainThread?.id ? nil : threadId }
  /// What a monitor device reads, without opening it.
  private var shownThread: TeammatesStore.Thread? {
    sideId.flatMap { store.thread(teammateId: teammateId, threadId: $0) } ?? (sideId == nil ? mainThread : nil)
  }
  private var currentThreadId: String? { opened?.thread.id ?? shownThread?.id }
  private var failure: ArgusProtocol.TeammateThreadFailure? {
    currentThreadId.flatMap { store.thread(teammateId: teammateId, threadId: $0)?.failure }
  }

  var body: some View {
    content
      .background(theme.bg.ignoresSafeArea())
      .navigationTitle(teammate?.name ?? "Teammate")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .principal) { header }
        if sideId == nil {
          if host.hasControl {
            ToolbarItem(placement: .topBarTrailing) {
              Button { Task { await open(fresh: true) } } label: { Label("Start Fresh", systemImage: Icon.compose) }
                .disabled(opening || host.connection != .ready)
            }
          }
          ToolbarItem(placement: .topBarTrailing) { threadsButton }
          ToolbarItem(placement: .topBarTrailing) { pagesMenu }
        } else if host.hasControl, let id = sideId {
          ToolbarItem(placement: .topBarTrailing) {
            Button { Task { await archive(id) } } label: { Label("Archive", systemImage: Icon.archive) }
          }
        }
      }
      .sheet(isPresented: $showingThreads) {
        TeammateThreadsSheet(teammateId: teammateId) { show($0) }
      }
      .task {
        if teammate == nil { await store.loadDetail(id: teammateId) }
        await store.loadThreads(teammateId: teammateId)
      }
      // A rollover or a fresh start elsewhere moves the main chat on.
      .task(id: OpenKey(control: host.hasControl, mainId: sideId == nil ? mainThread?.id : nil)) {
        if host.hasControl { await open() }
      }
  }

  private struct OpenKey: Equatable {
    let control: Bool
    let mainId: String?
  }

  /// The teammate's name over its handle, so it's clear what to type to reach it
  /// from Slack or Linear. A side thread shows its title over where it came from.
  @ViewBuilder
  private var header: some View {
    if sideId != nil, let thread = shownThread ?? opened?.thread {
      headerLines(TeammateThreadRow.title(thread), TeammateThreadRow.meta(thread))
    } else if let teammate {
      headerLines(teammate.name, "@\(teammate.handle)\(teammate.enabled ? "" : " · paused")")
    }
  }

  private func headerLines(_ title: String, _ subtitle: String) -> some View {
    VStack(spacing: 0) {
      Text(title).font(.scaled(.subheadline).weight(.semibold)).lineLimit(1)
      Text(subtitle).font(.scaled(.caption)).foregroundStyle(theme.textSecondary).lineLimit(1)
    }
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.isHeader)
  }

  @ViewBuilder
  private var content: some View {
    if host.hasControl {
      if let opened {
        transcript(agentId: opened.agentId, sessionId: opened.sessionId)
      } else if openFailed {
        EmptyState(
          icon: Icon.warning, title: "Couldn't open the conversation",
          body: store.error ?? "The computer didn't answer."
        ) {
          Btn(label: "Retry", tone: .secondary, small: true, icon: Icon.refresh) { Task { await open() } }
            .fixedSize()
        }
      } else {
        Loading(label: "Waking \(teammate?.name ?? "the teammate")")
      }
    } else if let thread = shownThread {
      transcript(agentId: thread.agentId, sessionId: nil)
    } else {
      EmptyState(icon: Icon.chat, title: "No conversation yet", body: "A device with control can start one.")
    }
  }

  @ViewBuilder
  private func transcript(agentId: String, sessionId: String?) -> some View {
    VStack(spacing: 0) {
      if sideId == nil, let earlier = sideThreads.first(where: { $0.surface == .direct }) {
        earlierChatBar(earlier.id)
      }
      AgentTranscriptView(agentKey: agentId, isLive: !host.isGone(agentId)) { working in
        Telemetry.capture(.transcriptWorkLogOpened(working: working))
      }
      .artifactSheet { Telemetry.capture(.artifactOpened) }
      .environment(\.openDutyRun) { run in
        router.push(.run(id: run.runId, label: run.automationName))
      }
      if let failure {
        TeammateFailureBanner(
          failure: failure, onResume: host.hasControl && !resuming ? { Task { await resume() } } : nil)
      }
      if !host.hasControl {
        TranscriptFooterNote("This device can read conversations but not talk to teammates.")
      } else if host.isGone(agentId) {
        // A teammate's conversation outlives its agent; opening it again resumes it.
        TranscriptFooterNote {
          MutedText("\(teammate?.name ?? "The teammate") went to sleep.")
          Btn(label: opening ? "Waking" : "Wake it up", icon: Icon.play) { Task { await open() } }
            .disabled(opening)
        }
      } else {
        ChatInputView(agentId: agentId, sessionId: sessionId) { affordance in
          Telemetry.capture(.composerInput(affordance))
        }
      }
    }
    .task(id: agentId) { await host.loadAgentStatus(agentId: agentId) }
    // The computer holds back a teammate's message notification while its chat is on screen.
    .task(id: sessionId) {
      guard host.hasControl, let sessionId else { return }
      viewingToken = await host.reportViewing(sessionId: sessionId)
    }
    .onDisappear {
      guard let viewingToken else { return }
      Task { await host.stopViewing(token: viewingToken) }
    }
    // A turn ending is when its failure lands on the thread.
    .onChange(of: host.statusByAgent[agentId]?.status) {
      Task { await store.loadThreads(teammateId: teammateId) }
    }
  }

  /// Above a chat that started fresh: the earlier one is a tap away.
  private func earlierChatBar(_ id: String) -> some View {
    Button { show(id) } label: {
      HStack(spacing: 6) {
        Image(systemName: Icon.history)
        Text("Picked up from memory. Show the earlier chat")
      }
      .font(.scaled(.caption))
      .foregroundStyle(theme.textSecondary)
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
  }

  private var threadsButton: some View {
    Button { showingThreads = true } label: {
      HStack(spacing: 3) {
        Image(systemName: "bubble.left.and.bubble.right")
        if !sideThreads.isEmpty {
          Text("\(sideThreads.count)").font(.scaled(.caption).weight(.semibold)).monospacedDigit()
        }
      }
    }
    .accessibilityLabel("Threads")
    .accessibilityValue(sideThreads.isEmpty ? "" : "\(sideThreads.count)")
  }

  private var pagesMenu: some View {
    Menu {
      NavigationLink(value: Route.teammate(id: teammateId, page: .profile)) {
        Label("Profile", systemImage: Icon.person)
      }
      NavigationLink(value: Route.teammate(id: teammateId, page: .duties)) {
        Label("Duties", systemImage: Icon.automations)
      }
      NavigationLink(value: Route.teammate(id: teammateId, page: .memory)) {
        Label("Memory", systemImage: "brain")
      }
    } label: {
      Label("More", systemImage: Icon.ellipsis)
    }
  }

  /// A side thread is pushed over the main chat, so back returns to it.
  private func show(_ threadId: String) {
    router.push(.teammate(id: teammateId, page: .chat(threadId: threadId)))
  }

  private func resume() async {
    guard let threadId = currentThreadId else { return }
    resuming = true
    if let resumed = await store.resumeThread(teammateId: teammateId, threadId: threadId) {
      opened = resumed
    }
    resuming = false
  }

  private func archive(_ id: String) async {
    await store.archiveThread(teammateId: teammateId, threadId: id)
    router.pop()
  }

  private func open(fresh: Bool = false) async {
    opening = true
    openFailed = false
    let result = await store.openThread(
      teammateId: teammateId, threadId: fresh ? nil : sideId, fresh: fresh)
    opening = false
    guard let result else {
      openFailed = opened == nil
      return
    }
    opened = result
  }
}
