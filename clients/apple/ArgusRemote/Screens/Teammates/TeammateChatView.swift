import ArgusUI
import SwiftUI

/// One of a teammate's conversations: its transcript and composer.
///
/// Opening it wakes its agent, which needs control. A monitor device gets
/// a read-only transcript.
struct TeammateChatView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store

  let teammateId: String
  /// Nil is the teammate's one chat.
  let threadId: String?
  /// The threads that hang in the chat, as messages.
  var anchors: [RemoteMessage] = []
  /// Opens another of its conversations: an earlier chat.
  let onShowThread: (String) -> Void

  @State private var opened: ArgusProtocol.OpenedTeammateThread?
  @State private var opening = false
  @State private var openFailed = false
  @State private var resuming = false
  @State private var viewingToken: Int?

  private var teammate: TeammatesStore.Teammate? { store.teammate(teammateId) }
  private var mainThread: TeammatesStore.Thread? { store.mainThread(teammateId: teammateId) }
  private var targetId: String? { threadId ?? mainThread?.id }
  /// What a monitor device reads, without opening it.
  private var shownThread: TeammatesStore.Thread? {
    targetId.flatMap { store.thread(teammateId: teammateId, threadId: $0) }
  }
  /// A screen rebuilt over the same thread shows the agent it last opened while it wakes it again.
  private var current: ArgusProtocol.OpenedTeammateThread? {
    opened ?? targetId.flatMap { store.openedByThread[$0] }
  }
  /// The main chat's thread anchors, or a side thread's replies posted to Slack.
  private var interleaved: [RemoteMessage] {
    anchors + (threadId.map { store.slackPostMessages(teammateId: teammateId, threadId: $0) } ?? [])
  }
  private var failure: ArgusProtocol.TeammateThreadFailure? {
    (current?.thread.id ?? shownThread?.id).flatMap { store.thread(teammateId: teammateId, threadId: $0)?.failure }
  }

  var body: some View {
    content
      .slackPostDeleteConfirmation(host.hasControl ? store.slackPosts : nil)
      // A rollover or a fresh start elsewhere moves the main chat on.
      .task(id: OpenKey(control: host.hasControl, mainId: threadId == nil ? mainThread?.id : nil)) {
        if host.hasControl { await open() }
      }
  }

  private struct OpenKey: Equatable {
    let control: Bool
    let mainId: String?
  }

  @ViewBuilder
  private var content: some View {
    if host.hasControl {
      if let current {
        transcript(agentId: current.agentId, sessionId: current.sessionId)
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
      if threadId == nil, let earlier = store.sideThreads(teammateId: teammateId).first(where: { $0.surface == .direct }) {
        earlierChatBar(earlier.id)
      }
      AgentTranscriptView(agentKey: agentId, isLive: !host.isGone(agentId), interleaved: interleaved) { working in
        Telemetry.capture(.transcriptWorkLogOpened(working: working))
      }
      .artifactSheet(account: host.expectedClaudeAccountId(agentId: agentId)) { Telemetry.capture(.artifactOpened(via: .chat)) }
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
    // The computer holds back a teammate's message notification, and marks a thread read, while it's on screen.
    .task(id: sessionId) {
      guard host.hasControl, let sessionId else { return }
      viewingToken = await host.reportViewing(sessionId: sessionId)
    }
    .onDisappear {
      guard let viewingToken else { return }
      Task { await host.stopViewing(token: viewingToken) }
    }
    // A turn ending is when its failure, and a thread's new replies, land.
    .onChange(of: host.statusByAgent[agentId]?.status) {
      Task { await store.loadThreads(teammateId: teammateId) }
    }
  }

  /// Above a chat that started fresh: the earlier one is a tap away.
  private func earlierChatBar(_ id: String) -> some View {
    Button { onShowThread(id) } label: {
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

  private func resume() async {
    guard let threadId = current?.thread.id ?? shownThread?.id else { return }
    resuming = true
    if let resumed = await store.resumeThread(teammateId: teammateId, threadId: threadId) {
      opened = resumed
    }
    resuming = false
  }

  private func open() async {
    opening = true
    openFailed = false
    let result = await store.openThread(teammateId: teammateId, threadId: threadId)
    opening = false
    guard let result else {
      openFailed = current == nil
      return
    }
    opened = result
  }
}

/// How a side thread names itself: what it's about over where it came from.
enum TeammateThreadText {
  static func title(_ thread: TeammatesStore.Thread) -> String {
    let title = thread.title.trimmingCharacters(in: .whitespacesAndNewlines)
    return title.isEmpty ? "New conversation" : title
  }

  static func meta(_ thread: TeammatesStore.Thread) -> String {
    "\(thread.surface.label ?? "Earlier chat") · \(Labels.timeAgo(thread.lastActiveAt))"
  }
}
