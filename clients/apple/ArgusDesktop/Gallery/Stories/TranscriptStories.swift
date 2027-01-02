#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The agent pane, its transcript over the composer, in every state it waits in.
  enum TranscriptStories {
    static var all: [GalleryStory] {
      states.map { name, state in
        GalleryStory(
          "transcript/\(name)", size: CGSize(width: 960, height: 820), fixtures: GalleryFixtures.transcript(state),
          setup: { stage in GalleryFixtures.seedDraft(stage.host, state) }
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            // The window's viewer, as the main window provides it.
            .environment(viewer)
        }
      } + [
        // Tall enough for both replies' cards at once.
        GalleryStory(
          "transcript/references", size: CGSize(width: 960, height: 1400), fixtures: GalleryFixtures.transcript(.references)
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .environment(viewer)
        },
        // Day dividers and run headers, over a year of a teammate's chat.
        GalleryStory(
          "transcript/days", size: CGSize(width: 960, height: 1500), fixtures: GalleryFixtures.transcript(.days)
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .environment(viewer)
        },
        // A guest has written: every header line names its sender.
        GalleryStory(
          "transcript/days-guest", size: CGSize(width: 960, height: 820), fixtures: GalleryFixtures.transcript(.daysGuest)
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .environment(viewer)
        },
        // Mid-scroll at the bottom of a short window: yesterday's label pinned at the top.
        GalleryStory(
          "transcript/days-sticky", size: CGSize(width: 960, height: 640), fixtures: GalleryFixtures.transcript(.days)
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .environment(viewer)
            .environment(\.stickyDayAlwaysShown, true)
        },
        // `@ci-fixer` and `@reviewer` as pills, the agent asking CI Fixer, and where the front desk sent a message.
        GalleryStory(
          "transcript/teammate-mentions", size: CGSize(width: 960, height: 760),
          fixtures: GalleryFixtures.transcript(.teammateMentions).merging(GalleryFixtures.teammates()) { a, _ in a }
        ) {
          AgentPane(agentId: GalleryFixtures.transcriptAgent, sessionId: GalleryFixtures.transcriptSession)
            .environment(viewer)
            .environment(\.mentionableTeammates, GalleryFixtures.mentionTargets)
        },
        GalleryStory("transcript/notes", size: CGSize(width: 640, height: 300)) {
          VStack(spacing: 12) {
            notes(width: 640)
            notes(width: 300)
          }
          .frame(maxHeight: .infinity, alignment: .top)
        },
        GalleryStory(
          "transcript/question-expired-card", size: CGSize(width: 640, height: 80),
          fixtures: GalleryFixtures.transcript(.expiredQuestion)
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.expiredQuestionCall, depth: 0)
            .padding(16)
            .frame(maxHeight: .infinity, alignment: .top)
        },
        // An answered hand-off, opened: the answer, then the conversation it happened in.
        GalleryStory("transcript/ask-teammate-card", size: CGSize(width: 640, height: 200)) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.askTeammateCall, depth: 0)
            .environment(\.toolCardExpansion, openedAskCard)
            .environment(\.openEntityLink, OpenEntityLinkAction { _ in })
            .padding(16)
            .frame(maxHeight: .infinity, alignment: .top)
        },
        GalleryStory("transcript/ci-run-card", fixtures: GalleryFixtures.ciCards) {
          CiCardStack().padding(16)
        },
        GalleryStory("transcript/ci-checks-card", fixtures: GalleryFixtures.ciCards) {
          ReferenceCards([
            EntityReference(.pullRequest(repo: "acme/luma", number: GalleryFixtures.PullRequestScenario.draftConflicts.number), label: "#482")
          ])
          .environment(\.transcriptSessionId, GalleryFixtures.transcriptSession)
          .padding(16)
        },
        GalleryStory(
          "transcript/ci-watch", fixtures: GalleryFixtures.transcript(.idle).merging(GalleryFixtures.ciCards) { $1 }
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.ciWatchCall, depth: 0)
            .padding(16)
        },
        GalleryStory(
          "transcript/mcp-app", size: CGSize(width: 640, height: 260), fixtures: GalleryFixtures.transcript(.idle)
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.mcpAppCall, depth: 0)
            .environment(\.mcpAppLoader, McpAppLoader { _ in GalleryFixtures.mcpAppResource })
            .padding(16)
            .frame(maxHeight: .infinity, alignment: .top)
        },
        GalleryStory(
          "agent/mcp-servers", size: CGSize(width: 320, height: 420), fixtures: GalleryFixtures.transcript(.idle)
        ) {
          AgentMcpServersView(agentId: GalleryFixtures.transcriptAgent)
            .frame(maxHeight: .infinity, alignment: .top)
        },
        GalleryStory(
          "agent/side-question", size: CGSize(width: 420, height: 420),
          fixtures: GalleryFixtures.transcript(.idle), setup: askSide
        ) {
          // As the composer's popover sizes it.
          SideQuestionPanel(agentId: GalleryFixtures.transcriptAgent)
            .padding(14)
            .frame(width: 420)
            .frame(maxHeight: 520)
            .frame(maxHeight: .infinity, alignment: .top)
        },
        // Images before their bytes arrive, at their own aspect ratio; the last doesn't say its size.
        GalleryStory(
          "transcript/image-loading", size: CGSize(width: 640, height: 600),
          setup: { stage in GalleryFixtures.seedChatImages(stage.host, .loading) }
        ) {
          ChatImagesSample().environment(viewer)
        },
        GalleryStory(
          "transcript/image-failed", size: CGSize(width: 640, height: 600),
          setup: { stage in GalleryFixtures.seedChatImages(stage.host, .failed) }
        ) {
          ChatImagesSample().environment(viewer)
        },
        // Two screenshots an agent shows by path on a line of their own, between its text.
        GalleryStory(
          "transcript/agent-image-loaded", size: CGSize(width: 640, height: 440),
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .loaded) }
        ) {
          AgentImagesSample().environment(viewer)
        },
        GalleryStory(
          "transcript/agent-image-loading", size: CGSize(width: 640, height: 340),
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .loading) }
        ) {
          AgentImagesSample().environment(viewer)
        },
        // The first one the computer won't serve (no Retry), the second failed to fetch.
        GalleryStory(
          "transcript/agent-image-unavailable", size: CGSize(width: 640, height: 340),
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .unavailable) }
        ) {
          AgentImagesSample().environment(viewer)
        },
        GalleryStory("transcript/image-viewer-file", size: CGSize(width: 960, height: 700)) {
          ImageViewerPanel()
            .environment(fileViewer)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        },
        GalleryStory(
          "agent/mcp-servers-signing-in", size: CGSize(width: 320, height: 480),
          fixtures: GalleryFixtures.transcript(.idle), setup: signInToLinear
        ) {
          AgentMcpServersView(agentId: GalleryFixtures.transcriptAgent)
            .frame(maxHeight: .infinity, alignment: .top)
        },
      ]
    }

    @MainActor private static let viewer = ImageViewerState()

    /// Every state of a run card, stacked: each reads its own run, and the last stopped getting answers.
    struct CiCardStack: View {
      var body: some View {
        VStack(alignment: .leading, spacing: 10) {
          ForEach(GalleryFixtures.CiCardState.allCases, id: \.self) { state in
            CiRunLiveCard(repo: "acme/luma", sessionId: nil, runId: state.rawValue, label: "CI #\(state.rawValue % 100)")
          }
          CiRunCardView(
            card: GalleryFixtures.ciStaleCard, runId: GalleryFixtures.CiCardState.inProgress.rawValue,
            staleSince: Date().addingTimeInterval(-3 * 60))
        }
      }
    }

    /// A screenshot a message links to, open in the window's viewer.
    @MainActor static let fileViewer: ImageViewerState = {
      let viewer = ImageViewerState()
      let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../..")
      viewer.presentFile(
        sessionId: GalleryFixtures.transcriptSession,
        path: repo.appendingPathComponent("clients/argus-web/hosted/public/og.png").standardizedFileURL.path)
      return viewer
    }()

    /// Short and long notes, wide and narrow: a long one wraps instead of losing its end.
    static func notes(width: CGFloat) -> some View {
      VStack(spacing: 8) {
        NoteDivider(note: RemoteMessageNote(kind: .limit), label: "Continuing at 16:00")
        NoteDivider(note: RemoteMessageNote(kind: .account), label: "Switched to the Work account")
        NoteDivider(
          note: RemoteMessageNote(kind: .limit),
          label: "Your Claude plan reached its limit. This chat carries on at 16:00, when the plan resets.")
      }
      .padding(16)
      .frame(width: width)
    }

    static func signInToLinear(_ stage: GalleryStage) async {
      await stage.host.actOnMcpServer(
        agentId: GalleryFixtures.transcriptAgent, server: "plugin:team-tools:linear", action: .signIn)
    }

    private static func askSide(_ stage: GalleryStage) async {
      await stage.host.askSide(agentId: GalleryFixtures.transcriptAgent, question: "Is Aubrey a male or female name?")
    }

    /// Loaded before the pane appears, so the table lays out the whole chat at once.
    static func load(_ host: HostStore) async {
      let agent = GalleryFixtures.transcriptAgent
      await host.loadAgentStatus(agentId: agent)
      await host.loadTranscript(agentId: agent)
      await host.loadQueue(agentId: agent)
    }

    static let states: [(String, GalleryFixtures.TranscriptState)] = [
      ("idle", .idle), ("working", .working), ("permission", .permission), ("question", .question),
      ("secret", .secret), ("question-expired", .expiredQuestion), ("plan", .plan), ("subagents", .subagents), ("stopped", .stopped), ("limit", .limit), ("empty", .empty),
      ("handoff", .handoff), ("command", .command), ("artifact", .artifact), ("woke", .woke), ("child-callback", .childCallback),
      ("streaming", .streaming), ("thinking", .thinking), ("replied", .replied),
    ]
  }

  /// A message's attachments and a screenshot the agent read, opened.
  private struct ChatImagesSample: View {
    var body: some View {
      VStack(alignment: .leading, spacing: 16) {
        TranscriptMessageView(agentKey: GalleryFixtures.transcriptAgent, message: GalleryFixtures.chatImageMessage)
        ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.chatImageReadCall, depth: 0)
          .environment(\.toolCardExpansion, openedReadCard)
      }
      .padding(16)
      .frame(maxHeight: .infinity, alignment: .top)
    }
  }

  /// An agent's reply with a line of screenshots, drawn by the Mac transcript's own message view.
  /// The image mid-sentence and the web image stay text.
  private struct AgentImagesSample: View {
    @Environment(HostStore.self) private var host
    @State private var rendered = TranscriptMarkdown.render(markdown: GalleryFixtures.agentImageMarkdown)

    var body: some View {
      TranscriptMessageText(
        rendered: rendered, unit: nil, agentKey: GalleryFixtures.transcriptAgent,
        imagesChanged: host.chatImages.localRevision)
        .padding(16)
        .frame(maxHeight: .infinity, alignment: .top)
    }
  }

  @MainActor private let openedReadCard: ToolCardExpansion = {
    let expansion = ToolCardExpansion()
    expansion.expanded[GalleryFixtures.chatImageReadCall.id] = true
    return expansion
  }()

  /// The hand-off card's story shows it opened.
  @MainActor private let openedAskCard: ToolCardExpansion = {
    let expansion = ToolCardExpansion()
    expansion.expanded[GalleryFixtures.askTeammateCall.id] = true
    return expansion
  }()
#endif
