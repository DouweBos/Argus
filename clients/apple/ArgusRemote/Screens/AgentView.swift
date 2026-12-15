import ArgusUI
import SwiftUI

/// One agent's transcript and the input that drives it — the body of a session
/// screen's tab. The screen around it owns the title and toolbar.
struct AgentView: View {
  @Environment(\.theme) private var theme
  @Environment(AppStore.self) private var app
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(ImageViewerState.self) private var imageViewer

  let agentId: String
  let label: String

  @State private var viewingToken: Int?
  @State private var messageSheet: MessageSheet?
  @State private var resuming = false
  @State private var mcpApps: McpAppLoader?

  /// The edit or fork sheet a message's menu opened.
  struct MessageSheet: Identifiable {
    let message: RemoteMessage
    let fork: Bool
    var id: String { "\(fork ? "fork" : "edit"):\(message.id)" }
  }

  private var sessionId: String? { host.statusByAgent[agentId]?.sessionId }

  /// Nothing to hand over until the session behind the agent is known — the
  /// desktop addresses screens by session, not by agent.
  private var handoff: Handoff? {
    guard host.hostFeatures.handoff, let sessionId, let identity = app.identity else { return nil }
    let status = host.statusByAgent[agentId]

    return Handoff(
      hostKey: ArgusBase64.encodeURL(identity.desktopStaticKey ?? Data()),
      sessionId: sessionId,
      agentId: agentId,
      label: label,
      projectName: status?.projectName,
      repoRoot: nil)
  }
  private var isGone: Bool { host.isGone(agentId) }

  var body: some View {
    VStack(spacing: 0) {
      AgentTranscriptView(agentKey: agentId, isLive: !isGone) { working in
        Telemetry.capture(.transcriptWorkLogOpened(working: working))
      }
      .artifactSheet(account: host.expectedClaudeAccountId(agentId: agentId)) { Telemetry.capture(.artifactOpened(via: .chat)) }
      .environment(\.messageMenu, messageMenu)
      .environment(\.mcpAppLoader, mcpApps)
      // A run pill asks the host for the run's session from this chat's, as its card does.
      .environment(
        \.openEntityLink,
        OpenEntityLinkAction { [sessionId] link in
          NotificationRouter.shared.openAssistantRoute(link.path, via: .chat, sessionId: sessionId)
        })
      // A stopped agent the host still knows keeps its composer, with Resume above it.
      if host.hasControl, !host.goneAgents.contains(agentId) {
        ChatInputView(agentId: agentId, sessionId: sessionId) { affordance in
          Telemetry.capture(.composerInput(affordance))
        }
      } else if isGone {
        stoppedFooter
      }
    }
    .background(theme.bg.ignoresSafeArea())
    .environment(\.openContinuedAgent, OpenContinuedAgentAction { open($0, label: Labels.agentName($0)) })
    .environment(\.startNewAgent, StartNewAgentAction { await startNewAgent(replacing: $0) })
    .task { await host.loadRunners() }
    .task(id: sessionId) {
      mcpApps = sessionId.map { session in
        McpAppLoader { [host] tool in await host.mcpApp(sessionId: session, toolName: tool) }
      }
    }
    // Handoff: the Mac this agent runs on offers to take it back over.
    .userActivity(Handoff.activityType, isActive: handoff != nil) { activity in
      guard let handoff else { return }
      activity.title = label
      activity.isEligibleForHandoff = true
      activity.addUserInfoEntries(from: handoff.userInfo)
    }
    .environment(\.openFileLink, fileLinkAction)
    // Always asked, not only when the session is unknown: a cached status
    // can belong to an agent that has since been shut down.
    .task { await host.loadAgentStatus(agentId: agentId) }
    // The computer keeps a warm agent in the session on screen, so the next start there is instant.
    .task(id: sessionId) {
      guard host.hasControl, let sessionId else { return }
      viewingToken = await host.reportViewing(sessionId: sessionId)
    }
    .onDisappear {
      guard let viewingToken else { return }
      Task { await host.stopViewing(token: viewingToken) }
    }
    .sheet(item: $messageSheet) { sheet in
      messageSheetView(sheet)
    }
  }

  /// One the host has forgotten picks its conversation back up in a fresh agent, as a saved chat does.
  @ViewBuilder
  private var stoppedFooter: some View {
    if host.hasControl, host.canResume(agentId: agentId) {
      TranscriptFooterNote {
        MutedText("This agent has stopped.")
        Btn(label: resuming ? "Resuming" : "Resume in a new agent", icon: Icon.plus, action: resume)
          .disabled(resuming)
      }
    } else {
      TranscriptFooterNote("This agent has stopped, so it can't take new messages.")
    }
  }

  private func resume() {
    resuming = true
    Task {
      do {
        let agent = try await host.resumeAgent(agentId, via: .button)
        resuming = false
        guard let agent, agent.agentId != agentId else { return }
        open(agent, label: label)
      } catch {
        resuming = false
        host.report(error)
      }
    }
  }

  /// A fresh agent in the stopped one's session takes its place; the stopped one is let go.
  private func startNewAgent(replacing stoppedId: String) async {
    guard let sessionId,
      let agent = await host.spawnAgent(sessionId: sessionId, permissionMode: app.defaultPermissionMode)
    else { return }
    open(agent, label: Labels.agentName(agent))
    await host.stopAgent(agentId: stoppedId)
  }

  /// A new agent in this session opens as its tab here, as on the Mac; one elsewhere is pushed.
  private func open(_ agent: RemoteAgentStatus, label: String) {
    if let sessionId, agent.sessionId == sessionId {
      router.focusedAgents[session: sessionId] = agent.agentId
    } else {
      router.push(.agent(id: agent.agentId, label: label))
    }
  }

  /// Copy for any message; edit and fork only while the agent runs, this phone
  /// has control and the agent's runner can rewind its chat.
  private var messageMenu: MessageMenu {
    MessageMenu(
      canChange: host.hasControl && !isGone && host.supportsTranscriptFork(agentId: agentId),
      canReply: host.hasControl && !isGone
    ) { action, message in
      switch action {
      case .reply: host.reply(to: message, agentId: agentId)
      case .copy:
        guard let text = message.copyText else { return }
        Clipboard.copy(text)
        Telemetry.capture(.messageAction(action: .copy, role: Self.role(message), success: true))
      case .edit: messageSheet = MessageSheet(message: message, fork: false)
      case .fork: messageSheet = MessageSheet(message: message, fork: true)
      }
    }
  }

  @ViewBuilder
  private func messageSheetView(_ sheet: MessageSheet) -> some View {
    let role = Self.role(sheet.message)
    if sheet.fork {
      MessageForkSheet(agentKey: agentId, message: sheet.message) { forked, target in
        Telemetry.capture(
          .messageAction(
            action: target == .session ? .forkSession : .forkAgent, role: role, success: forked != nil))
        guard let forked else { return }
        open(forked.agent, label: Labels.agentName(forked.agent))
      }
    } else {
      MessageEditSheet(agentKey: agentId, message: sheet.message) { success in
        Telemetry.capture(.messageAction(action: .edit, role: role, success: success))
      }
    }
  }

  private static func role(_ message: RemoteMessage) -> TelemetryEvent.MessageRole {
    message.role == .user ? .user : .assistant
  }

  /// File paths in the transcript open the viewer; reading needs control.
  private var fileLinkAction: OpenFileLinkAction? {
    guard let sessionId, host.hasControl else { return nil }
    return OpenFileLinkAction { [router, imageViewer] ref in
      if imageViewer.presentFile(sessionId: sessionId, path: ref.path) {
        return Telemetry.capture(.imageViewerUsed(action: .openFile))
      }
      router.push(.file(sessionId: sessionId, path: ref.path, line: ref.line, source: .chatLink))
    }
  }
}

extension HostStore {
  /// Shut down, or stopped on its own: it can't take new messages.
  func isGone(_ agentId: String) -> Bool {
    goneAgents.contains(agentId) || statusByAgent[agentId]?.status == .stopped
  }
}

extension TelemetryEvent {
  /// A composer's input affordance, a chat's or a start's.
  static func composerInput(_ affordance: ChatInputAffordance) -> TelemetryEvent {
    affordance == .followUp ? .followUpUsed : .inputUsed(affordance: affordance.rawValue)
  }
}
