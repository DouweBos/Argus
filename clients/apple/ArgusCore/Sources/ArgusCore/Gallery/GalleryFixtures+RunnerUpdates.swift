import ArgusKit
import Foundation

extension GalleryFixtures {
  /// Claude Code and Codex both behind, with Claude Code's agents still running the old one.
  public static var runnerUpdatesAvailable: [ArgusProtocol.RunnerUpdate] {
    [
      runnerUpdate("claude-code", "Claude Code", from: "2.1.333", to: "2.1.340", method: .native, runningAgents: 2),
      runnerUpdate("codex", "Codex", from: "0.46.0", to: "0.48.1", method: .npm),
    ]
  }

  /// One update a few seconds in, one that failed, one waiting on a busy agent and one done.
  public static var runnerUpdatesProgress: [ArgusProtocol.RunnerUpdate] {
    let now = Date().timeIntervalSince1970 * 1000
    var updating = runnerUpdate("claude-code", "Claude Code", from: "2.1.333", to: "2.1.340", method: .native)
    updating.status = .updating
    updating.step = .verifying
    updating.stepLabel = "Checking the installed version"
    updating.stepIndex = 1
    updating.startedAt = now - 5_000
    var failed = runnerUpdate("codex", "Codex", from: "0.46.0", to: "0.48.1", method: .npm)
    failed.status = .failed
    failed.error = "npm couldn't write to /usr/local/lib/node_modules: permission denied."
    var waiting = runnerUpdate("gemini", "Gemini CLI", from: "0.9.0", to: "0.11.2", method: .homebrew, busyAgents: 1)
    waiting.status = .updating
    waiting.step = .waiting
    waiting.stepLabel = "Waiting for 1 agent to finish its turn"
    waiting.stepIndex = 0
    waiting.startedAt = now - 42_000
    var updated = runnerUpdate("cursor", "Cursor Agent", from: "2025.11.06", to: "2025.11.25", method: .native)
    updated.status = .updated
    return [updating, failed, waiting, updated]
  }

  /// `runner_updates.get` answering with the two outdated runners.
  public static var runnerUpdates: [String: String] {
    let state = ArgusProtocol.RunnerUpdatesState(
      updates: runnerUpdatesAvailable, checkedAt: Date().timeIntervalSince1970 * 1000, checking: false)
    let json = (try? String(data: ProtocolCodec.encoder.encode(state), encoding: .utf8)) ?? "{}"
    return [
      RemoteMethod.runnerUpdatesGet.rawValue: json,
      RemoteMethod.runnerUpdatesUpdate.rawValue: json,
      RemoteMethod.runnerUpdatesDismiss.rawValue: json,
    ]
  }

  private static func runnerUpdate(
    _ id: String, _ name: String, from: String, to: String, method: ArgusProtocol.RunnerInstallMethod,
    busyAgents: Int = 0, runningAgents: Int = 0
  ) -> ArgusProtocol.RunnerUpdate {
    ArgusProtocol.RunnerUpdate(
      runnerId: id, displayName: name, icon: runnerIcon(id), installedVersion: from, latestVersion: to,
      method: method, status: .available, stepIndex: 0, stepCount: 3, busyAgents: busyAgents,
      runningAgents: runningAgents)
  }
}
