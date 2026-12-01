import AppKit
import ArgusCore
import ArgusKit

/// What quitting does to the agents on this app's host: kept running for the
/// next launch to pick back up, or stopped.
struct QuitDecision: Equatable {
  typealias Source = ArgusProtocol.CommandsTypes.PrepareQuitParamsSource

  var stopAgents: Bool
  var source: Source

  static let update = QuitDecision(stopAgents: false, source: .update)
}

extension DesktopModel {
  /// Agents quitting this app would stop: none when it only watches another app's host.
  var runningAgentCount: Int {
    guard supervisor.state == .running else { return 0 }
    return store.statusByAgent.values.filter { $0.status == .running }.count
  }

  /// Settle what happens to the agents; nil when the user cancelled the quit.
  func decideQuit() async -> QuitDecision? {
    if restartingForUpdate { return .update }
    let setting = await quitSetting()
    let running = runningAgentCount
    // Idle agents only stay when asked to: they'd hold memory for nothing.
    if running == 0 { return QuitDecision(stopAgents: setting != .keep, source: .setting) }
    switch setting {
    case .keep: return QuitDecision(stopAgents: false, source: .setting)
    case .stop: return QuitDecision(stopAgents: true, source: .setting)
    default: return await askAboutRunningAgents(running)
    }
  }

  private func quitSetting() async -> ArgusProtocol.AppSettingsQuitWithAgentsRunning {
    guard supervisor.state == .running, let backend = localBackend else { return .ask }
    let settings = try? await backend.request(ArgusProtocol.Commands.GetAppSettings.self, EmptyParams())
    return settings?.quitWithAgentsRunning ?? .ask
  }

  private func askAboutRunningAgents(_ running: Int) async -> QuitDecision? {
    let alert = NSAlert()
    alert.messageText = running == 1 ? "An agent is still running" : "\(running) agents are still running"
    alert.informativeText =
      "Keep them running and Argus picks them back up when it opens again, or stop them now."
    alert.addButton(withTitle: "Keep Running")
    alert.addButton(withTitle: "Stop Agents")
    alert.addButton(withTitle: "Cancel")
    alert.buttons[2].keyEquivalent = "\u{1b}"
    alert.showsSuppressionButton = true
    alert.suppressionButton?.title = "Don't ask again"
    let stop: Bool
    switch alert.runModal() {
    case .alertFirstButtonReturn: stop = false
    case .alertSecondButtonReturn: stop = true
    default: return nil
    }
    if alert.suppressionButton?.state == .on {
      await rememberQuitChoice(stop: stop)
    }
    return QuitDecision(stopAgents: stop, source: .dialog)
  }

  private func rememberQuitChoice(stop: Bool) async {
    guard let backend = localBackend else { return }
    struct Params: Encodable, Sendable { let settings: [String: JSONValue] }
    _ = try? await backend.request(
      method: ArgusProtocol.Commands.SetAppSettings.name,
      Params(settings: ["quit_with_agents_running": .string(stop ? "stop" : "keep")]),
      as: ArgusProtocol.AppSettings.self)
    MacTelemetry.capture(.settingsChanged(setting: .quitWithAgentsRunning))
  }

  /// Tell our host what to do with its agents before it's asked to stop.
  func prepareHostQuit(_ decision: QuitDecision) async {
    guard supervisor.state == .running, let backend = localBackend else { return }
    _ = try? await backend.request(
      ArgusProtocol.Commands.PrepareQuit.self,
      .init(stopAgents: decision.stopAgents, source: decision.source))
  }
}
