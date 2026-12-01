import ArgusKit
import SwiftUI

/// An agent's status as a colored badge, in the tone of its status dot, as wide as the
/// widest status so a column of them lines up. What it's blocked on outranks its state.
public struct AgentStatusBadge: View {
  let agent: RemoteAgentStatus

  public init(_ agent: RemoteAgentStatus) {
    self.agent = agent
  }

  public var body: some View {
    ZStack(alignment: .leading) {
      ForEach(Self.allLabels, id: \.self) { Badge(label: $0).hidden() }
      Badge(label: Labels.awaitingLabel(agent) ?? Labels.statusLabel(agent.status), tone: agent.statusTone)
    }
    .accessibilityElement(children: .combine)
  }

  static let allLabels: [String] =
    ([.running, .requiresAction, .error, .stopped, .idle] as [RemoteAgentState]).map(Labels.statusLabel)
    + ([.permission, .question, .plan] as [RemoteAwaiting]).map(Labels.awaitingLabel)
}

extension RemoteAgentStatus {
  /// Its status dot's and badge's tone: anything it's waiting on you for is a warning.
  public var statusTone: Tone { awaiting != nil ? .warning : status.tone }
}
