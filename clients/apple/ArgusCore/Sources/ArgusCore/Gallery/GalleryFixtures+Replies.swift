import ArgusKit
import Foundation

/// The `replied` transcript: replies quoting earlier messages, then the runner, model and effort
/// changing between turns, each marked by a divider.
extension GalleryFixtures {
  static var replied: [[String: Any]] {
    [
      user("q0", 1, "Put the iPad transcript in the reading column, like the Mac."),
      assistant("m5", 12, text: ["The transcript now reads in the same column as the composer on the iPad."]),
      quoting(
        "r0", 14, "Does that hold on a 13-inch iPad in landscape too?", quoted: "m5", role: "assistant",
        text: "The transcript now reads in the same column as the composer on the iPad."),
      assistant(
        "r1", 15,
        text: ["Yes: 700pt is narrower than the 13-inch in landscape, so it centres there with room on both sides."]),
      change("c0", 16, runner: ("Claude Code", "Codex"), model: ("claude-opus-5-5", "gpt-5.5-codex")),
      quoting(
        "r2", 17, "Check this against the Mac's reading column.", quoted: "r1", role: "assistant",
        text: "Yes: 700pt is narrower than the 13-inch in landscape, so it centres there with room on both sides."),
      assistant("r3", 19, text: ["Same 700pt cap on both, from `ReadingColumn.maxWidth`."]),
      change("c1", 20, model: ("gpt-5.5-codex", "gpt-5.5")),
      change("c2", 21, effort: (nil, "high")),
      change("c3", 22, model: ("gpt-5.5", "gpt-5.5-codex"), effort: ("high", "xhigh")),
    ]
  }

  /// The message the composer's chip replies to in the `replied` story.
  public static var pendingReply: RemoteMessage {
    RemoteMessage(id: "r3", role: .assistant, textBlocks: ["Same 700pt cap on both, from `ReadingColumn.maxWidth`."])
  }

  private static func quoting(
    _ id: String, _ minute: Double, _ reply: String, quoted: String, role: String, text: String
  ) -> [String: Any] {
    var message = user(id, minute, reply)
    message["quote"] = ["message_id": quoted, "role": role, "text": text]
    return message
  }

  private static func change(
    _ id: String, _ minute: Double, runner: (String, String)? = nil, model: (String?, String?)? = nil,
    effort: (String?, String?)? = nil
  ) -> [String: Any] {
    var change: [String: Any] = [:]
    if let runner { change["runner"] = ["from": runner.0, "to": runner.1] }
    if let model { change["model"] = step(model) }
    if let effort { change["effort"] = step(effort) }
    return [
      "id": id, "role": "system", "text_blocks": ["Settings changed"], "tool_calls": [], "timestamp": t(minute),
      "change": change,
    ]
  }

  /// A nil end is the default, sent as JSON null.
  private static func step(_ value: (String?, String?)) -> [String: Any] {
    ["from": value.0 as Any? ?? NSNull(), "to": value.1 as Any? ?? NSNull()]
  }
}
