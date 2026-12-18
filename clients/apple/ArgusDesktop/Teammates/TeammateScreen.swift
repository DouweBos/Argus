import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates/:teammateId[/…]`: one teammate. Its conversation by default;
/// Settings shows its pages beside a list of them, each its own route.
struct TeammateScreen: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  let teammateId: String
  let page: TeammatePage

  private var showsSettings: Bool {
    if case .chat = page { false } else { true }
  }

  var body: some View {
    let teammate = store.teammate(teammateId)
    Group {
      if let teammate {
        if case .chat(let threadId, let messageId) = page {
          TeammateConversation(teammate: teammate, threadId: threadId)
            .environment(\.revealMessageId, messageId)
        } else {
          // The Mac has no overview of its own: the list beside the first page is one.
          TeammateSettings(teammate: teammate, page: page == .overview ? .profile : page)
        }
      } else if store.loaded {
        EmptyState(
          icon: Icon.teammates, title: "Teammate not found", body: "It may have been deleted on this host."
        ) {
          Button("Back to Teammates") { model.navigate(.teammates) }
        }
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .navigationTitle(teammate?.name ?? "Teammate")
    .navigationSubtitle(subtitle(teammate))
    .toolbar {
      ToolbarItem(placement: .principal) {
        Picker("Page", selection: Binding(get: { showsSettings }, set: show)) {
          Text("Conversation").tag(false)
          Text("Settings").tag(true)
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        .fixedSize()
      }
      // New teammates start paused; this is where one gets turned on, on either page.
      if let teammate {
        ToolbarItem(placement: .primaryAction) {
          Toggle(
            teammate.enabled ? "Enabled" : "Paused",
            isOn: Binding(
              get: { teammate.enabled },
              set: { on in
                Task {
                  await store.setEnabled(teammateId, on)
                  // Its duties switch with it; reload them so the Duties page shows it.
                  await store.loadDetail(id: teammateId)
                }
              })
          )
          .toggleStyle(.argusSwitch)
          .help(teammate.enabled ? "Pause its duties" : "Turn it on so its duties run")
        }
      }
    }
    .task {
      if !store.loaded { await store.refresh() }
      await store.loadDetail(id: teammateId)
    }
  }

  private func subtitle(_ teammate: TeammatesStore.Teammate?) -> String {
    guard let teammate else { return "" }
    if showsSettings { return page.settingsTitle }
    return "@\(teammate.handle)\(teammate.enabled ? "" : " · paused")"
  }

  /// Settings opens on its first page.
  private func show(_ settings: Bool) {
    guard settings != showsSettings else { return }
    model.navigate(.teammate(id: teammateId, page: settings ? .profile : .chat(threadId: nil)))
  }
}

/// The teammate's one chat, like a DM. Each Slack, Linear or handoff thread
/// sits in it as the message that started it; its replies open beside it,
/// the way a chat app shows a thread.
private struct TeammateConversation: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  let teammate: TeammatesStore.Teammate
  let threadId: String?

  @State private var main: ArgusProtocol.OpenedTeammateThread?
  @State private var side: ArgusProtocol.OpenedTeammateThread?
  @State private var failed = false

  private var sideThreads: [TeammatesStore.Thread] { store.sideThreads(teammateId: teammate.id) }
  /// The route names a thread other than the chat itself.
  private var sideId: String? { threadId == main?.thread.id ? nil : threadId }

  var body: some View {
    HStack(spacing: 0) {
      Group {
        if let main {
          VStack(spacing: 0) {
            if let earlier = sideThreads.first(where: { $0.surface == .direct }) {
              TeammateEarlierChatBar { show(earlier.id) }
            }
            TeammateChat(
              teammate: teammate, threadId: main.thread.id, agentId: main.agentId, sessionId: main.sessionId,
              interleaved: store.anchorMessages(teammateId: teammate.id, openThreadId: sideId)
            )
            .environment(\.openTeammateThread) { anchor in
              MacTelemetry.capture(.teammateThreadOpened(surface: anchor.surface))
              show(anchor.threadId)
            }
          }
          .id(main.agentId)
        } else if failed {
          EmptyState(
            icon: "exclamationmark.bubble", title: "Couldn't open the conversation",
            body: store.error ?? "The host didn't answer."
          ) {
            Button("Try Again") { Task { await openMain() } }
          }
        } else {
          ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      if sideId != nil {
        Divider()
        sidePanel.frame(width: 400)
      }
    }
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        Button { Task { await startFresh() } } label: { Label("Start Fresh", systemImage: "square.and.pencil") }
          .help("Start a fresh chat. It keeps its memory.")
      }
    }
    // A rollover or a fresh start elsewhere moves the chat on.
    .task(id: store.mainThread(teammateId: teammate.id)?.id) { await openMain() }
    .task(id: sideId) { await openSide() }
    .task { await store.loadThreads(teammateId: teammate.id) }
  }

  @ViewBuilder private var sidePanel: some View {
    VStack(spacing: 0) {
      HStack(spacing: 6) {
        let thread = sideId.flatMap { store.thread(teammateId: teammate.id, threadId: $0) }
        if let icon = thread?.surface.icon { Image(systemName: icon).foregroundStyle(.secondary) }
        Text(thread.map { $0.title.isEmpty ? "Thread" : $0.title } ?? "Thread")
          .font(.scaled(.headline)).lineLimit(1)
        Spacer()
        if let id = thread?.id {
          Button { Task { await archive(id) } } label: { Image(systemName: "archivebox") }
            .buttonStyle(.argusBorderless)
            .help("Archive")
            .accessibilityLabel("Archive")
        }
        Button { model.navigate(.teammate(id: teammate.id, page: .chat(threadId: nil))) } label: {
          Image(systemName: "xmark")
        }
        .buttonStyle(.argusBorderless)
        .help("Close")
        .accessibilityLabel("Close")
      }
      .padding(.horizontal, 12).padding(.vertical, 8)
      Divider()
      if let side {
        TeammateChat(
          teammate: teammate, threadId: side.thread.id, agentId: side.agentId, sessionId: side.sessionId,
          interleaved: store.slackPostMessages(teammateId: teammate.id, threadId: side.thread.id)
        )
        .id(side.agentId)
        .slackPostDeleteConfirmation(store.slackPosts)
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
  }

  private func show(_ id: String) {
    model.navigate(.teammate(id: teammate.id, page: .chat(threadId: id)))
  }

  private func openMain() async {
    failed = false
    main = await store.openThread(teammateId: teammate.id)
    failed = main == nil
  }

  private func openSide() async {
    side = nil
    guard let sideId else { return }
    side = await store.openThread(teammateId: teammate.id, threadId: sideId)
  }

  private func startFresh() async {
    guard let fresh = await store.openThread(teammateId: teammate.id, fresh: true) else { return }
    main = fresh
    if threadId != nil { model.navigate(.teammate(id: teammate.id, page: .chat(threadId: nil))) }
  }

  private func archive(_ id: String) async {
    await store.archiveThread(teammateId: teammate.id, threadId: id)
    model.navigate(.teammate(id: teammate.id, page: .chat(threadId: nil)))
  }
}

/// A teammate thread's transcript and input: the session chat, without the
/// session's start workspace, since a teammate's folder is not a project.
private struct TeammateChat: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates
  let teammate: TeammatesStore.Teammate
  let threadId: String
  let agentId: String
  let sessionId: String
  /// Placed among its messages: the main chat's thread anchors, a Slack thread's posted replies.
  var interleaved: [RemoteMessage] = []

  @State private var resuming = false
  @State private var viewingToken: Int?

  private var failure: ArgusProtocol.TeammateThreadFailure? {
    teammates.thread(teammateId: teammate.id, threadId: threadId)?.failure
  }

  // Waits for the first page, so the greeting never sits under "Reading chat".
  private var isEmpty: Bool {
    store.hasLoadedTranscript(for: agentId) && interleaved.isEmpty && store.visibleMessages(for: agentId).isEmpty && (store.queuedByAgent[agentId] ?? []).isEmpty
      && store.transcriptErrorByAgent[agentId] == nil
  }

  var body: some View {
    VStack(spacing: 0) {
      TranscriptView(
        agentKey: agentId, sessionId: sessionId, showsEmptyState: false, interleaved: interleaved,
        senderName: teammate.name)
        .overlay {
          if isEmpty { TeammateGreeting(teammate: teammate).allowsHitTesting(false) }
        }
        .environment(\.openDutyRun) { run in
          model.navigate(.automation(id: run.automationId, runId: run.runId))
        }
      if let failure {
        TeammateFailureBanner(failure: failure, onResume: resuming ? nil : { Task { await resume() } })
          .clipShape(.rect(cornerRadius: 8))
          .readingColumn()
          .padding(.top, 8)
      }
      ChatInputView(agentId: agentId, sessionId: sessionId) { affordance in
        MacTelemetry.capture(input: affordance)
      }
    }
    // A turn ending is when its failure lands on the thread.
    .onChange(of: store.statusByAgent[agentId]?.status) {
      Task { await teammates.loadThreads(teammateId: teammate.id) }
    }
    .task {
      await store.watchAgent(agentId, on: true)
      await store.loadTranscript(agentId: agentId)
      await store.loadCapabilities(agentId: agentId)
      if store.statusByAgent[agentId] == nil { await store.loadAgentStatus(agentId: agentId) }
    }
    // The host holds back this teammate's message banners while its chat is in front.
    .task { viewingToken = await store.reportViewing(sessionId: sessionId) }
    .onDisappear {
      Task { await store.watchAgent(agentId, on: false) }
      if let viewingToken { Task { await store.stopViewing(token: viewingToken) } }
    }
  }

  private func resume() async {
    resuming = true
    await teammates.resumeThread(teammateId: teammate.id, threadId: threadId)
    resuming = false
  }
}
