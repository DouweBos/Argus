import ArgusCore
import ArgusKit
import Foundation

/// Replying to a message: the transcript's Reply puts it on the store, the composer shows it as a
/// chip and sends it with the next message.
extension ComposerModel {
  /// The message the next send replies to; a start composer has no chat to quote.
  public var quote: RemoteMessageQuote? {
    starter == nil ? host.replyQuote(agentId: agentId) : nil
  }

  public func clearQuote() {
    guard quote != nil else { return }
    host.clearReplyQuote(except: nil)
  }

  /// The chip's label: whose words, as the transcript names them.
  public static func quoteAuthor(_ quote: RemoteMessageQuote) -> String {
    switch quote.role {
    case .user: "You"
    case .assistant: "Agent"
    case .system: "Note"
    }
  }
}
