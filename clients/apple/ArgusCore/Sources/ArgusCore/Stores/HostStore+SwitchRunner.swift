import ArgusKit
import Foundation

/// The same chat moves to another runner: same agent, tab and transcript. The host captures
/// `agent_runner_switched` and draws the change divider.
extension HostStore {
  /// Whether the host waits for the reply in progress before switching; throws the host's reason.
  /// A nil `model` is that runner's default.
  @discardableResult
  public func switchRunner(agentId: String, runnerId: String, model: String?) async throws -> Bool {
    guard let backend else { throw Transport.TransportError.notReady }
    let result = try await backend.request(
      .agentsSwitchRunner,
      ArgusProtocol.MethodsTypes.AgentsSwitchRunnerParams(agentId: agentId, runnerId: runnerId, model: model),
      as: ArgusProtocol.MethodsTypes.AgentsSwitchRunnerResult.self)
    if !result.deferred { await loadAgentStatus(agentId: agentId) }
    return result.deferred
  }
}
