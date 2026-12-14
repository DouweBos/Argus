import ArgusCore
import Foundation
import Testing

@testable import Argus

/// A message's right-click actions, under the same conditions the hover bar had.
@MainActor
struct TranscriptMessageMenuTests {
  private func message(_ id: String, _ role: String, _ text: String = "Validate on blur") throws -> RemoteMessage {
    let json: [String: Any] = ["id": id, "role": role, "text_blocks": [text], "timestamp": 1_000, "tool_calls": []]
    return try JSONDecoder().decode(RemoteMessage.self, from: JSONSerialization.data(withJSONObject: json))
  }

  private func titles(_ message: RemoteMessage, live: Bool, reply: Bool) -> [String] {
    let model = TranscriptModel()
    model.actionsEnabled = live
    model.reply = reply ? { _ in } : nil
    return TranscriptMessageMenu.entries(for: message, model: model).map(\.title)
  }

  @Test func yourMessageInALiveChat() throws {
    #expect(
      titles(try message("u1", "user"), live: true, reply: true)
        == ["Reply", "Copy Message", "Edit Message", "Fork from Here"])
  }

  @Test func theAgentsMessageHasNoEdit() throws {
    #expect(titles(try message("a1", "assistant"), live: true, reply: true) == ["Reply", "Copy Message", "Fork from Here"])
  }

  @Test func aSavedChatOnlyCopies() throws {
    #expect(titles(try message("a1", "assistant"), live: false, reply: false) == ["Copy Message"])
  }

  @Test func aMessageWithNothingShownHasNoMenu() throws {
    #expect(titles(try message("a1", "assistant", " "), live: true, reply: true).isEmpty)
  }
}
