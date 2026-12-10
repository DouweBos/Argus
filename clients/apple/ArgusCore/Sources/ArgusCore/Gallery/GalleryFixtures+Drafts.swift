import ArgusKit
import Foundation

/// A reply mid-stream, for the `streaming` and `thinking` transcript states.
extension GalleryFixtures {
  static var askedToStream: [String: Any] {
    user("u2", 20, "Good. Now check the Mac and the phone draw replies the same way, and say what differs.")
  }

  static var streamed: [[String: Any]] {
    [
      finalAnswer,
      askedToStream,
      assistant(
        "m6", 22, text: ["Comparing the two message rows first."],
        calls: [
          call(
            "c7", "Read",
            ["file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusDesktop/Shell/Transcript/TranscriptRows.swift"],
            output: "1\timport ArgusUI\n2\timport SwiftUI"),
          call(
            "c8", "Read",
            ["file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusUI/Sources/ArgusUI/Views/TranscriptMessageView.swift"],
            output: "1\timport ArgusCore\n2\timport SwiftUI"),
        ]),
    ]
  }

  /// The block the agent is writing in `state`, if it's writing one.
  public static func draft(_ state: TranscriptState) -> AgentReplyDraft? {
    switch state {
    case .streaming:
      AgentReplyDraft(
        id: "gallery-draft", kind: .text,
        text: """
          They match where it counts. Both draw a reply as plain text on the canvas, in the reading column, \
          with **no box** around it, and both keep code blocks in their own scrolling card.

          Two things differ:

          1. The Mac shows the timestamp on hover; the phone prints it under every reply.
          2. The phone's code blocks wrap at the column, while the Mac's
          """)
    case .thinking:
      AgentReplyDraft(
        id: "gallery-thinking", kind: .thinking,
        text: """
          The user wants both platforms compared. The Mac's rows live in TranscriptRows.swift and draw text through \
          a TextKit view, while the phone goes through MarkdownView. I should read both before saying anything, \
          then check how each handles code blocks and timestamps, since those are the likeliest to differ
          """)
    default: nil
    }
  }

  /// Puts `state`'s draft in the store, as `agent.draft` events would.
  @MainActor
  public static func seedDraft(_ host: HostStore, _ state: TranscriptState) {
    host.draftsByAgent[transcriptAgent] = draft(state)
    if state == .replied { host.reply(to: pendingReply, agentId: transcriptAgent) }
  }
}
