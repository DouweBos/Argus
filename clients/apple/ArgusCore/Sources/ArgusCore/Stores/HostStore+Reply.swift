import ArgusKit
import Foundation

/// The message a transcript's Reply picked for the composer to quote. The host records it on the
/// user message and captures `agent_message_quoted`; clients count nothing here.
public struct ReplyQuote: Hashable, Sendable {
  public var agentId: String
  public var quote: RemoteMessageQuote

  public init(agentId: String, quote: RemoteMessageQuote) {
    self.agentId = agentId
    self.quote = quote
  }
}

extension HostStore {
  /// Whether Reply is offered on this message: one with words, already on the computer.
  public static func canReply(to message: RemoteMessage) -> Bool {
    message.role != .system && message.copyText != nil && !isOptimistic(id: message.id)
  }

  /// Quotes `message` in `agentId`'s composer; nil `text` quotes all of it.
  public func reply(to message: RemoteMessage, agentId: String, text: String? = nil) {
    let words = (text ?? message.copyText ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !words.isEmpty else { return }
    replyQuote = ReplyQuote(
      agentId: agentId, quote: RemoteMessageQuote(messageId: message.id, role: message.role, text: words))
  }

  /// The pending quote for this agent's composer, if it's the one being replied in.
  public func replyQuote(agentId: String) -> RemoteMessageQuote? {
    replyQuote?.agentId == agentId ? replyQuote?.quote : nil
  }

  /// Drops the pending quote; with `except`, only one picked in another agent's chat.
  public func clearReplyQuote(except agentId: String? = nil) {
    guard let replyQuote, replyQuote.agentId != agentId else { return }
    self.replyQuote = nil
  }
}
