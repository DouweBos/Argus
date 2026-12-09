import ArgusKit
import Foundation

/// Newer runner CLIs, over `runner_updates.get` / `.update` / `.dismiss`. The host checks,
/// installs and keeps the dismissals, so every client shows the same card.
extension HostStore {
  public func loadRunnerUpdates(refresh: Bool = false) async {
    guard let backend else { return }
    guard
      let state = try? await backend.request(
        .runnerUpdatesGet, ArgusProtocol.MethodsTypes.RunnerUpdatesGetParams(refresh: refresh ? true : nil),
        as: ArgusProtocol.RunnerUpdatesState.self)
    else { return }
    runnerUpdates = state
  }

  /// Starts the update; progress arrives as `runner_updates.changed`.
  public func updateRunner(_ runnerId: String) async {
    await runnerUpdatesRequest(
      .runnerUpdatesUpdate, ArgusProtocol.MethodsTypes.RunnerUpdatesUpdateParams(runnerId: runnerId))
  }

  /// Hides one row until a newer version comes out; nil hides them all.
  public func dismissRunnerUpdate(_ runnerId: String?) async {
    await runnerUpdatesRequest(
      .runnerUpdatesDismiss, ArgusProtocol.MethodsTypes.RunnerUpdatesDismissParams(runnerId: runnerId))
  }

  private func runnerUpdatesRequest<P: Encodable & Sendable>(_ method: RemoteMethod, _ params: P) async {
    guard let backend else { return }
    do {
      runnerUpdates = try await backend.request(method, params, as: ArgusProtocol.RunnerUpdatesState.self)
    } catch {
      if !Self.isQuiet(error) { hooks.errorReported(error, "runner_updates") }
    }
  }
}
