import ArgusKit
import Foundation

/// The decisions an agent is waiting on, and how each one is headed.
public enum PendingPrompts {
  /// Calls still awaiting a decision: top-level ones in the last `window`
  /// messages, where they sit, plus any a sub-agent asks for, lifted out of its
  /// call however far up the transcript that is.
  public static func calls(
    in messages: [RemoteMessage], window: Int = 40, isPending: (RemoteToolCall) -> Bool
  ) -> [RemoteToolCall] {
    let tailStart = max(messages.count - window, 0)
    return messages.enumerated().flatMap { index, message in
      message.toolCalls.flatMap { call in
        let nested = nestedPending(in: call, isPending: isPending)
        return index >= tailStart && isPending(call) ? [call] + nested : nested
      }
    }
  }

  private static func nestedPending(
    in call: RemoteToolCall, isPending: (RemoteToolCall) -> Bool
  ) -> [RemoteToolCall] {
    (call.children ?? []).flatMap { child -> [RemoteToolCall] in
      guard case .toolUse(let nested) = child else { return [] }
      return (isPending(nested) ? [nested] : []) + nestedPending(in: nested, isPending: isPending)
    }
  }

  public static func title(for call: RemoteToolCall) -> String {
    switch PendingForm.of(name: call.name, input: call.input) {
    case .question: "Question from the agent"
    case .plan: "Plan ready for review"
    case .secret: "The agent needs a secret"
    case .buttons: "Permission needed"
    }
  }
}

extension HostStore {
  /// Calls in `messages` the agent is waiting on, plus forwarded prompts whose
  /// call sits in a page that isn't loaded.
  public func pendingCalls(agentKey: String, in messages: [RemoteMessage]) -> [RemoteToolCall] {
    let found = PendingPrompts.calls(in: messages) { isToolCallPending(agentKey: agentKey, call: $0) }
    let ids = Set(found.map(\.id))
    let unloaded = prompts.values
      .filter { $0.agentId == agentKey && !ids.contains($0.toolUseId) }
      .sorted { $0.toolUseId < $1.toolUseId }
      .map(RemoteToolCall.init(prompt:))
      .filter { isToolCallPending(agentKey: agentKey, call: $0) }
    return found + unloaded
  }
}
