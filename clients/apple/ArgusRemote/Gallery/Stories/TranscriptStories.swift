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
        GalleryStory(
          "transcript/question-expired-card", screen: false, chrome: false,
          fixtures: GalleryFixtures.transcript(.expiredQuestion)
        ) {
          ToolCallCard(agentKey: GalleryFixtures.transcriptAgent, call: GalleryFixtures.expiredQuestionCall, depth: 0)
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

    static let states: [(String, GalleryFixtures.TranscriptState)] = [
      ("idle", .idle), ("working", .working), ("permission", .permission), ("question", .question),
      ("secret", .secret), ("question-expired", .expiredQuestion), ("plan", .plan), ("subagents", .subagents), ("stopped", .stopped), ("limit", .limit), ("empty", .empty),
      ("handoff", .handoff), ("command", .command), ("artifact", .artifact), ("woke", .woke),
      ("streaming", .streaming), ("thinking", .thinking),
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
#endif
