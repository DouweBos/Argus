import ArgusKit
import Foundation

/// The ACP Registry: browse its agents and add, update or remove them as
/// runners on the computer. A binary keeps installing after the request
/// answers, so callers poll `loadRunnerRegistry` while `isInstalling`.
extension HostStore {
  /// `refresh` waits for the registry instead of the computer's cached copy.
  public func loadRunnerRegistry(refresh: Bool = false) async {
    guard let backend else { return }
    do {
      runnerRegistry = try await backend.request(
        ArgusProtocol.Methods.RunnersRegistry.self, .init(refresh: refresh ? true : nil))
    } catch {
      report(error, scope: "runner_registry")
    }
  }

  public func perform(_ action: RunnerRegistryAction, on agent: ArgusProtocol.RunnerRegistryAgent) async {
    guard let backend else { return }
    do {
      let updated: ArgusProtocol.RunnerRegistryAgent?
      switch action {
      case .add:
        updated = try await backend.request(ArgusProtocol.Methods.RunnersRegistryAdd.self, .init(id: agent.id)).agent
      case .update:
        updated = try await backend.request(ArgusProtocol.Methods.RunnersRegistryUpdate.self, .init(id: agent.id)).agent
      case .remove:
        updated = try await backend.request(ArgusProtocol.Methods.RunnersRegistryRemove.self, .init(id: agent.id)).agent
      }
      replaceRegistryAgent(updated ?? agent, removed: updated == nil)
      await reloadRunners()
    } catch {
      report(error, scope: "runner_registry")
    }
  }

  private func replaceRegistryAgent(_ agent: ArgusProtocol.RunnerRegistryAgent, removed: Bool) {
    guard var listing = runnerRegistry else { return }
    if removed {
      listing.agents.removeAll { $0.id == agent.id }
    } else if let index = listing.agents.firstIndex(where: { $0.id == agent.id }) {
      listing.agents[index] = agent
    }
    runnerRegistry = listing
  }
}
