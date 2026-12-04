import ArgusCore
import ArgusUI
import SwiftUI

/// The bundled device tools, each with its machine prereqs checked live, and
/// the conductor version agents drive devices with.
struct ToolsSettingsTab: View {
  @Environment(HostSettingsModel.self) private var host
  @State private var toggles: [String: Bool]?

  var body: some View {
    SettingsPage {
      SettingsGroup("Device", footer: "Turn off the tools you don't use to keep Argus's UI focused.") {
        if let toggles {
          ForEach(DesktopTool.all) { tool in
            ToolRow(tool: tool, toggles: toggles) { set(tool.id, $0) }
          }
        } else {
          SettingsLoading()
        }
      }
      SimulatorKeyboardSection()
      ConductorVersionSection()
      DeviceHostsSection()
      EasDeviceHostsSection()
      SettingsError(text: host.error)
    }
    .task(id: host.loaded) {
      guard host.backend != nil else { return }
      toggles = await host.run(ArgusProtocol.Commands.GetEnabledTools.self, EmptyParams()) ?? [:]
    }
  }

  private func set(_ id: String, _ on: Bool) {
    var next = toggles ?? [:]
    next[id] = on
    toggles = next
    Task {
      await host.run(ArgusProtocol.Commands.SetEnabledTools.self, .init(userEnabled: next))
      MacTelemetry.capture(.settingsChanged(setting: .toolToggled))
      if id == "macos-apps" { MacTelemetry.capture(.macAppsToggled(enabled: on)) }
    }
  }
}

private struct ToolRow: View {
  @Environment(\.theme) private var theme
  let tool: DesktopTool
  let toggles: [String: Bool]
  let set: @MainActor (Bool) -> Void

  var body: some View {
    let on = DesktopTool.userEnabled(tool.id, in: toggles)
    let missing = on ? DesktopTool.missingRequirements(tool.id, in: toggles) : []
    SettingsRow(tool.name, description: tool.description) {
      Toggle(tool.name, isOn: Binding(get: { on }, set: set))
        .toggleStyle(.argusSwitch)
        .controlSize(.small)
    } detail: {
      if !missing.isEmpty {
        Text("Needs: \(missing.joined(separator: ", "))").font(.scaled(.caption)).foregroundStyle(theme.warning)
      }
      // Checks only run for tooling you've turned on.
      if on, !tool.prereqs.isEmpty {
        PrereqListView(ids: tool.prereqs)
      }
    }
  }
}

/// Simulators read keys through the Mac's layout, as Simulator.app does.
private struct SimulatorKeyboardSection: View {
  @Environment(HostSettingsModel.self) private var host

  var body: some View {
    SettingsGroup("Simulators") {
      if let settings = host.settings {
        SettingsToggleRow(
          "Match the Mac's keyboard layout",
          description: "Give iOS simulators this Mac's keyboard layout when Argus starts driving them, so keys land as they're labelled.",
          isOn: Binding(
            get: { settings.simulatorMatchKeyboardLayout != false },
            set: { next in
              Task {
                await host.save(.simulatorMatchKeyboardLayout, ["simulator_match_keyboard_layout": .bool(next)]) {
                  $0.simulatorMatchKeyboardLayout = next
                }
              }
            }))
      } else {
        SettingsLoading()
      }
    }
  }
}
