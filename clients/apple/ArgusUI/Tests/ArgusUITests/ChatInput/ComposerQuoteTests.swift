import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@MainActor
@Suite("Composer quote")
struct ComposerQuoteTests {
  private let host = FakeComposerHost()
  private let quote = RemoteMessageQuote(messageId: "m1", role: .assistant, text: "Use a mutex here")

  private func model(agentId: String = "a1", status: String = "idle") -> ComposerModel {
    let json = #"{"agent_id":"\#(agentId)","session_id":"s1","status":"\#(status)"}"#
    host.statusByAgent[agentId] = try? JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
    return ComposerModel(
      agentId: agentId, sessionId: "s1", host: host, style: .desktop,
      preferences: Preferences(suiteName: "quote-\(UUID().uuidString)"))
  }

  private func settle() async {
    for _ in 0..<10 { await Task.yield() }
  }

  @Test("a reply rides the next send and the chip clears")
  func sends() async {
    let composer = model()
    host.replyQuote = ReplyQuote(agentId: "a1", quote: quote)
    #expect(composer.quote == quote)
    composer.text = "why?"
    composer.submit()
    await settle()
    #expect(host.sent.map(\.quote) == [quote])
    #expect(composer.quote == nil)
  }

  @Test("a reply queued after the turn carries the quote too")
  func queues() async {
    let composer = model(status: "running")
    host.replyQuote = ReplyQuote(agentId: "a1", quote: quote)
    composer.text = "after this"
    composer.submit(afterTurn: true)
    await settle()
    #expect(host.queued.map(\.quote) == [quote])
  }

  @Test("Esc drops the quote, and only then: with none it does nothing")
  func escape() {
    let composer = model()
    host.replyQuote = ReplyQuote(agentId: "a1", quote: quote)
    #expect(composer.handle(.escape))
    #expect(composer.quote == nil && host.replyQuote == nil)
    #expect(ComposerKeymap.action(for: .escape, menuOpen: false, isRunning: false) == .ignore)
    #expect(ComposerKeymap.action(for: .escape, menuOpen: true, isRunning: false, hasQuote: true) == .menuDismiss)
  }

  @Test("another agent's composer neither shows the quote nor keeps it once it loads")
  func otherAgent() async {
    host.replyQuote = ReplyQuote(agentId: "a1", quote: quote)
    let other = model(agentId: "a2")
    #expect(other.quote == nil)
    await other.load()
    #expect(host.replyQuote == nil)
  }

  @Test("the chip names whose words they are")
  func author() {
    #expect(ComposerModel.quoteAuthor(quote) == "Agent")
    #expect(ComposerModel.quoteAuthor(RemoteMessageQuote(messageId: "m2", role: .user, text: "x")) == "You")
    #expect(MessageQuoteView.excerpt("```swift\nlet a = 1\n\n  **b** `c`\n```") == "let a = 1 b c")
  }
}

@Suite("Change divider")
struct ChangeMarkerTests {
  private func step(_ from: String?, _ to: String?) -> RemoteMessageChange.Step { .init(from: from, to: to) }

  @Test("runner, then the model's short name when one was picked")
  func runner() {
    let change = RemoteMessageChange(runner: step("Claude Code", "Codex"), model: step("claude-opus-5-5", "gpt-5.5"))
    #expect(ChangeMarker.label(change) == "Switched to Codex · gpt-5.5")
    #expect(ChangeMarker.label(RemoteMessageChange(runner: step("Claude Code", "Codex"), model: step("x", nil)))
      == "Switched to Codex")
  }

  @Test("model, effort, or both")
  func modelAndEffort() {
    #expect(ChangeMarker.label(RemoteMessageChange(model: step("opus", "claude-sonnet-5-5"))) == "Model changed to Sonnet 5.5")
    #expect(ChangeMarker.label(RemoteMessageChange(effort: step(nil, "high"))) == "Effort changed to High")
    #expect(ChangeMarker.label(RemoteMessageChange(effort: step("high", nil))) == "Effort changed to Default")
    #expect(
      ChangeMarker.label(RemoteMessageChange(model: step(nil, "claude-sonnet-5-5"), effort: step(nil, "xhigh")))
        == "Sonnet 5.5 · Extra high effort")
  }

  @Test("a model a runner reported reads as the picker names it")
  func reported() throws {
    let json = #"{"value":"sonnet","displayName":"Sonnet","description":"","resolvedModel":"claude-sonnet-5-5"}"#
    let model = try JSONDecoder().decode(RemoteModelInfo.self, from: Data(json.utf8))
    #expect(ChangeMarker.label(RemoteMessageChange(model: step(nil, "sonnet")), models: [model]) == "Model changed to Sonnet 5.5")
  }
}
