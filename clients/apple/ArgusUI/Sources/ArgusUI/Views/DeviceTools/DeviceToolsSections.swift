import ArgusCore
import ArgusKit
import SwiftUI

/// A small bordered button, the panel's one button look.
private struct ToolButton: View {
  let title: String
  var role: ButtonRole?
  let action: () async -> Void

  init(_ title: String, role: ButtonRole? = nil, action: @escaping () async -> Void) {
    self.title = title
    self.role = role
    self.action = action
  }

  var body: some View {
    Button(title, role: role) { Task { await action() } }
      .buttonStyle(.bordered)
      .controlSize(.small)
  }
}

/// The foreground app as a muted id, or why there is none.
private struct ForegroundAppLine: View {
  @Environment(\.theme) private var theme
  let app: String?

  var body: some View {
    Text(app ?? "No app in the foreground")
      .font(.scaled(size: 11.5, design: app == nil ? .default : .monospaced))
      .foregroundStyle(theme.textSecondary)
      .lineLimit(1)
      .truncationMode(.middle)
  }
}

struct DeviceToolsLocationGroup: View {
  let model: DeviceToolsModel
  @State private var custom = ""

  var body: some View {
    SettingsGroup("Location") {
      SettingsRow("Preset") {
        Menu("Choose") {
          ForEach(DeviceLocationPreset.all) { preset in
            Button(preset.name) {
              Task { await model.setLocation(latitude: preset.latitude, longitude: preset.longitude) }
            }
          }
        }
        .fixedSize()
        .clickable()
      }
      SettingsRow("Custom", stacked: true) {
        HStack(spacing: 8) {
          ThemedTextField(placeholder: "Latitude, longitude", text: $custom, mono: true, input: .code) {
            Task { await setCustom() }
          }
          .textFieldStyle(.plain)
          ToolButton("Set") { await setCustom() }
            .disabled(DeviceLocationPreset.parse(custom) == nil)
        }
      }
      if model.supports(.clearLocation) {
        SettingsRow("Simulated location", description: "Back to the simulator's default.") {
          ToolButton("Clear") { await model.run(.init(action: .clearLocation)) }
        }
      }
    }
  }

  private func setCustom() async {
    guard let point = DeviceLocationPreset.parse(custom) else { return }
    await model.setLocation(latitude: point.latitude, longitude: point.longitude)
  }
}

struct DeviceToolsAppGroup: View {
  let model: DeviceToolsModel
  let app: String?

  var body: some View {
    SettingsGroup("App") {
      HStack(spacing: 8) {
        ForegroundAppLine(app: app)
        Spacer(minLength: 8)
        ToolButton("Terminate", role: .destructive) { await model.run(.init(action: .terminateApp)) }
        ToolButton("Relaunch") { await model.run(.init(action: .relaunchApp)) }
      }
      .disabled(app == nil)
    }
  }
}

struct DeviceToolsPermissionsGroup: View {
  @Environment(\.theme) private var theme
  let model: DeviceToolsModel
  let permissions: [ArgusProtocol.DevicePermission]
  let app: String?

  var body: some View {
    SettingsGroup("Permissions", footer: app == nil ? "Open an app to change its permissions." : nil) {
      ForEach(permissions, id: \.rawValue) { permission in
        HStack(spacing: 10) {
          Image(systemName: DeviceToolLabels.permissionIcon(permission))
            .font(.scaled(size: 12))
            .foregroundStyle(theme.textSecondary)
            .frame(width: 18)
          Text(DeviceToolLabels.permission(permission))
            .font(.scaled(size: 13, weight: .medium))
            .foregroundStyle(theme.text)
          Spacer(minLength: 8)
          Menu("Change") {
            Button("Grant") { Task { await model.permission(permission, .grant) } }
            Button("Revoke") { Task { await model.permission(permission, .revoke) } }
            Button("Reset") { Task { await model.permission(permission, .reset) } }
          }
          .fixedSize()
          .clickable(app != nil)
        }
        .disabled(app == nil)
      }
    }
  }
}

struct DeviceToolsPushGroup: View {
  let model: DeviceToolsModel
  let app: String?
  @State private var payload = ""

  var body: some View {
    SettingsGroup("Notifications", footer: "Plain text becomes the alert; a JSON object is sent as is.") {
      VStack(alignment: .leading, spacing: 8) {
        ThemedTextField(placeholder: "Message or JSON payload", text: $payload, multiline: true, lines: 2...6)
        HStack {
          ForegroundAppLine(app: app)
          Spacer(minLength: 8)
          ToolButton("Send push") {
            if await model.push(payload) { payload = "" }
          }
          .disabled(app == nil || payload.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
      }
    }
  }
}

struct DeviceToolsURLGroup: View {
  let model: DeviceToolsModel
  @State private var url = ""

  var body: some View {
    SettingsGroup("Open URL") {
      HStack(spacing: 8) {
        ThemedTextField(placeholder: "https:// or myapp://", text: $url, mono: true, input: .code) {
          Task { await open() }
        }
        .textFieldStyle(.plain)
        ToolButton("Open") { await open() }
          .disabled(url.trimmingCharacters(in: .whitespaces).isEmpty)
      }
    }
  }

  private func open() async {
    if await model.openURL(url) { url = "" }
  }
}
