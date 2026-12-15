import ArgusCore
import ArgusKit
import Foundation

/// A stopped agent: what its card says, and bringing it back from the card or a send.
extension ComposerModel {
  /// Nil while the agent runs, and in a start composer.
  public var stopNotice: StoppedAgentNotice? {
    guard starter == nil else { return nil }
    return StoppedAgentNotice.make(status, canResume: host.canResume(agentId: agentId))
  }

  /// Sending resumes the agent first.
  var resumesOnSend: Bool { stopNotice?.canResume == true }

  /// Resume and send, once it's back; the draft stays put if it doesn't come back.
  func resumeThenSend(message: String, images: [RemoteImageAttachment], displayText: String?) {
    Task {
      guard let agent = await resume(via: .send) else { return }
      // A new agent in its place has a transcript of its own, without the quoted message.
      let quote = agent.agentId == agentId ? quote : nil
      // A new agent in its place gets the message, so the host won't clear this one's draft.
      clearComposer(hostClears: agent.agentId == agentId)
      clearLinks()
      clearQuote()
      await host.sendMessage(
        agentId: agent.agentId, message: message, images: images, displayText: displayText, isRetry: false,
        quote: quote)
    }
  }

  /// The resumed agent, nil when it didn't come back (`resumeError` says why).
  @discardableResult
  public func resume(via: AgentResumeVia) async -> RemoteAgentStatus? {
    guard !resuming else { return nil }
    resuming = true
    resumeError = nil
    defer { resuming = false }
    do {
      guard let agent = try await host.resumeAgent(agentId, via: via) else {
        resumeError = "The agent couldn't be resumed."
        return nil
      }
      if agent.agentId != agentId { onResumedAs?(agent) }
      return agent
    } catch {
      resumeError = HostStore.describe(error)
      return nil
    }
  }
}
