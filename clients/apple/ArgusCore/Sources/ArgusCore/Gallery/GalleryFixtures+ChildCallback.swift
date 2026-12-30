import ArgusKit
import Foundation

/// An orchestrator that started two children with `notify_parent` and got one callback note for both: one went
/// idle, the other needs an answer. Shared by the Mac and iOS stories; spec/components/agent-message.md.
extension GalleryFixtures {
  static var childCallbackChat: [[String: Any]] {
    [
      user("cb0", 1, "Fix the login redirect and add the missing upload tests, in parallel."),
      assistant(
        "cb1", 2,
        text: [
          "Started two agents, one per fix, and asked both to call back when they stop."
        ]),
      [
        "id": "cb2", "role": "system", "text_blocks": [callbackNote], "tool_calls": [], "timestamp": t(14),
        "source": ["kind": "mcp", "tool": "parent_callback", "parent_label": "Argus"],
      ],
      assistant(
        "cb3", 15,
        text: [
          """
          The login fix is in with two commits; I'll review it next. The upload agent wants to know whether \
          to mock the network or run against the staging bucket, so I'm answering that first.
          """
        ]),
    ]
  }

  private static let callbackNote = """
    2 agents you started stopped.
    - [Fix the login redirect loop](argus://sessions/gs-login/agents/ga-login) (`ga-login`) is idle (its turn \
    ended). Git: 2 commits ahead of main, 0 behind, no uncommitted changes.
    - [Cover the upload retries](argus://sessions/gs-upload/agents/ga-upload) (`ga-upload`) needs an answer: \
    a question. Git: 0 commits ahead of main, 0 behind, 3 uncommitted changes.
    Read what they did with `get_agent_result` or `read_agent_transcript`; answer or redirect them with \
    `send_agent_message`.
    """

  /// The two children's cards under the note: one idle, one waiting on its question.
  static var childCallbackLookups: [String: String] {
    [
      "\(RemoteMethod.agentsStatus.rawValue)?agent_id=ga-login": GalleryJSON.encode([
        "agent": referenceAgent("ga-login", session: "gs-login", title: "Fix the login redirect loop", status: "idle")
      ]),
      "\(RemoteMethod.agentsStatus.rawValue)?agent_id=ga-upload": GalleryJSON.encode([
        "agent": referenceAgent(
          "ga-upload", session: "gs-upload", title: "Cover the upload retries", status: "requires_action")
      ]),
    ]
  }
}
