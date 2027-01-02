#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The agent screen, its transcript over the composer, in every state it waits in, and replies
  /// that haven't reached the computer: held while offline, and refused.
  enum TranscriptStories {
    static var all: [GalleryStory] {
      states.map { name, state in
        GalleryStory(
          "transcript/\(name)", fixtures: GalleryFixtures.transcript(state),
          setup: { stage in GalleryFixtures.seedDraft(stage.host, state) }
        ) {
          AgentView(agentId: GalleryFixtures.transcriptAgent, label: "Cap the iPad transcript")
            .navigationTitle("Cap the iPad transcript")
            .inlineNavigationTitle()
        }
      } + [
        GalleryStory("transcript/references", fixtures: GalleryFixtures.transcript(.references), settle: .seconds(3)) {
          AgentView(agentId: GalleryFixtures.transcriptAgent, label: "Cap the iPad transcript")
            .navigationTitle("Cap the iPad transcript")
            .inlineNavigationTitle()
        },
        // `@ci-fixer` and `@reviewer` as pills, the agent asking CI Fixer, and where the front desk sent a message.
        GalleryStory(
          "transcript/teammate-mentions",
          fixtures: GalleryFixtures.transcript(.teammateMentions).merging(GalleryFixtures.teammates()) { a, _ in a }
        ) {
          AgentView(agentId: GalleryFixtures.transcriptAgent, label: "Why is main red?")
            .navigationTitle("Why is main red?")
            .inlineNavigationTitle()
            .environment(\.mentionableTeammates, GalleryFixtures.mentionTargets)
        },
        // The first reply alone, whose agent, PR and issue cards the screen story scrolls past.
        GalleryStory(
          "transcript/references-first", screen: false, chrome: false,
          fixtures: GalleryFixtures.transcript(.references),
          setup: { stage in await stage.host.loadTranscript(agentId: GalleryFixtures.transcriptAgent) },
          settle: .seconds(3)
        ) {
          ReferencesFirstReply().padding(16)
        },
        GalleryStory("transcript/notes", screen: false, chrome: false) {
          notes(width: 360)
        },
        GalleryStory(
          "transcript/question-expired-card", screen: false, chrome: false,
          fixtures: GalleryFixtures.transcript(.expiredQuestion)
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.expiredQuestionCall, depth: 0)
            .padding(16)
        },
        // An answered hand-off, opened: the answer, then the conversation it happened in.
        GalleryStory("transcript/ask-teammate-card", screen: false, chrome: false) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.askTeammateCall, depth: 0)
            .environment(\.toolCardExpansion, openedAskCard)
            .environment(\.openEntityLink, OpenEntityLinkAction { _ in })
            .padding(16)
        },
        GalleryStory("transcript/ci-run-card", screen: false, chrome: false, fixtures: GalleryFixtures.ciCards) {
          CiCardStack().padding(16)
        },
        GalleryStory("transcript/ci-checks-card", screen: false, chrome: false, fixtures: GalleryFixtures.ciCards) {
          ReferenceCards([
            EntityReference(.pullRequest(repo: "acme/luma", number: GalleryFixtures.PullRequestScenario.draftConflicts.number), label: "#482")
          ])
          .environment(\.transcriptSessionId, GalleryFixtures.transcriptSession)
          .padding(16)
        },
        GalleryStory(
          "transcript/ci-watch", screen: false, chrome: false,
          fixtures: GalleryFixtures.transcript(.idle).merging(GalleryFixtures.ciCards) { $1 }
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.ciWatchCall, depth: 0)
            .padding(16)
        },
        GalleryStory(
          "transcript/mcp-app", screen: false, chrome: false, fixtures: GalleryFixtures.transcript(.idle),
          settle: .seconds(4)
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.mcpAppCall, depth: 0)
            .environment(\.mcpAppLoader, McpAppLoader { _ in GalleryFixtures.mcpAppResource })
            .padding(16)
        },
        GalleryStory("agent/mcp-servers", fixtures: GalleryFixtures.transcript(.idle)) {
          AgentMcpServersView(agentId: GalleryFixtures.transcriptAgent)
            .frame(maxHeight: .infinity, alignment: .top)
            .navigationTitle("MCP Servers")
            .inlineNavigationTitle()
        },
        GalleryStory(
          "agent/mcp-servers-signing-in", fixtures: GalleryFixtures.transcript(.idle),
          setup: { stage in
            await stage.host.actOnMcpServer(
              agentId: GalleryFixtures.transcriptAgent, server: "plugin:team-tools:linear", action: .signIn)
          }
        ) {
          AgentMcpServersView(agentId: GalleryFixtures.transcriptAgent)
            .frame(maxHeight: .infinity, alignment: .top)
            .navigationTitle("MCP Servers")
            .inlineNavigationTitle()
        },
        // Images before their bytes arrive, at their own aspect ratio; the last doesn't say its size.
        GalleryStory(
          "transcript/image-loading", screen: false, chrome: false,
          setup: { stage in GalleryFixtures.seedChatImages(stage.host, .loading) }
        ) {
          ChatImagesSample()
        },
        GalleryStory(
          "transcript/image-failed", screen: false, chrome: false,
          setup: { stage in GalleryFixtures.seedChatImages(stage.host, .failed) }
        ) {
          ChatImagesSample()
        },
        // Two screenshots an agent shows by path on a line of their own, between its text.
        GalleryStory(
          "transcript/agent-image-loaded", screen: false, chrome: false,
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .loaded) }
        ) {
          AgentImagesSample()
        },
        GalleryStory(
          "transcript/agent-image-loading", screen: false, chrome: false,
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .loading) }
        ) {
          AgentImagesSample()
        },
        // The first one the computer won't serve (no Retry), the second failed to fetch.
        GalleryStory(
          "transcript/agent-image-unavailable", screen: false, chrome: false,
          setup: { stage in GalleryFixtures.seedAgentImages(stage.host, .unavailable) }
        ) {
          AgentImagesSample()
        },
        GalleryStory("transcript/unsent-replies", screen: false, chrome: false) {
          VStack(alignment: .leading, spacing: 8) {
            SectionHeader(title: "Waiting for connection", count: waiting.count)
            ForEach(waiting) { FailedSendCard(agentKey: "a1", item: $0, waiting: true) }
            SectionHeader(title: "Not sent", count: 1)
            FailedSendCard(agentKey: "a1", item: refused)
          }
          .padding(16)
        },
      ]
    }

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

    static let states: [(String, GalleryFixtures.TranscriptState)] = [
      ("idle", .idle), ("working", .working), ("permission", .permission), ("question", .question),
      ("secret", .secret), ("question-expired", .expiredQuestion), ("plan", .plan), ("subagents", .subagents), ("stopped", .stopped), ("limit", .limit), ("empty", .empty),
      ("handoff", .handoff), ("command", .command), ("artifact", .artifact), ("woke", .woke), ("child-callback", .childCallback),
      ("streaming", .streaming), ("thinking", .thinking), ("replied", .replied), ("days", .days),
    ]

    private static let waiting = [
      FailedSend(
        id: "w1", body: "Looks good, also run the iOS gallery before you commit",
        displayText: nil, images: []),
      FailedSend(
        id: "w2", body: "And keep the pill under the title on iPad", displayText: nil, images: []),
    ]

    private static let refused = FailedSend(
      id: "f1", body: "Can you split the cache into its own commit?", displayText: nil, images: [])
  }

  /// Every state of a run card, stacked: each reads its own run, and the last stopped getting answers.
  private struct CiCardStack: View {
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

  /// The orchestrator's first reply, as the agent screen draws it.
  private struct ReferencesFirstReply: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      if let message = host.messagesByAgent[GalleryFixtures.transcriptAgent]?.first(where: { $0.id == "r1" }) {
        TranscriptMessageView(agentKey: GalleryFixtures.transcriptAgent, message: message)
      }
    }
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
    }
  }

  /// An agent's reply with a line of screenshots; the image mid-sentence and the web image stay text.
  private struct AgentImagesSample: View {
    var body: some View {
      TranscriptMessageView(agentKey: GalleryFixtures.transcriptAgent, message: GalleryFixtures.agentImageMessage)
        .padding(16)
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
