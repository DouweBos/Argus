import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@Suite("Agent status badge")
struct AgentStatusBadgeTests {
  /// Exhaustive on purpose: a new state fails to compile here until it's listed below.
  private static func listed(_ state: RemoteAgentState) -> RemoteAgentState {
    switch state {
    case .running, .requiresAction, .error, .stopped, .idle: state
    }
  }

  private static func listed(_ awaiting: RemoteAwaiting) -> RemoteAwaiting {
    switch awaiting {
    case .permission, .question, .plan: awaiting
    }
  }

  private func agent(_ status: String, awaiting: String? = nil) -> RemoteAgentStatus {
    let wait = awaiting.map { #","awaiting":"\#($0)""# } ?? ""
    let json = #"{"agent_id":"a","session_id":"s","status":"\#(status)"\#(wait)}"#
    return try! JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
  }

  @Test("sizes the column by every label a badge can show")
  func coversEveryLabel() {
    let states: [RemoteAgentState] = [.running, .requiresAction, .error, .stopped, .idle].map(Self.listed)
    let awaiting: [RemoteAwaiting] = [.permission, .question, .plan].map(Self.listed)
    let shown = Set(states.map(Labels.statusLabel) + awaiting.map(Labels.awaitingLabel))
    #expect(Set(AgentStatusBadge.allLabels) == shown)
  }

  @Test("waiting on you is a warning whatever the state; otherwise the state's tone")
  func tone() {
    #expect(agent("running", awaiting: "permission").statusTone == .warning)
    #expect(agent("idle", awaiting: "plan").statusTone == .warning)
    #expect(agent("running").statusTone == .accent)
    #expect(agent("stopped").statusTone == .success)
    #expect(agent("error").statusTone == .danger)
    #expect(agent("idle").statusTone == .muted)
  }
}
