import ArgusCore
import ArgusKit
import SwiftUI

/// Device Tools for one simulator or Android device: the Mac's popover and
/// the phone's sheet. Shows only the sections the device supports.
public struct DeviceToolsPanel: View {
  @Environment(\.theme) private var theme
  let model: DeviceToolsModel

  public init(model: DeviceToolsModel) {
    self.model = model
  }

  public var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 18) {
        status
        if let state = model.state {
          sections(state)
        } else if model.loading {
          ProgressView().frame(maxWidth: .infinity).padding(24)
        }
      }
      .padding(16)
    }
    .disabled(model.isRunning)
    .task { await model.load() }
  }

  @ViewBuilder
  private var status: some View {
    if let error = model.error {
      Label(error, systemImage: "exclamationmark.triangle")
        .font(.scaled(size: 12))
        .foregroundStyle(theme.error)
        .fixedSize(horizontal: false, vertical: true)
    } else if let notice = model.notice {
      Label(notice, systemImage: "checkmark.circle")
        .font(.scaled(size: 12))
        .foregroundStyle(theme.textSecondary)
    }
  }

  @ViewBuilder
  private func sections(_ state: DeviceToolsModel.State) -> some View {
    DeviceToolsHardwareGroup(model: model)
    if model.supports(.appearance) {
      SettingsGroup("Appearance") {
        SettingsRow("Theme") {
          SegmentedControl(
            value: binding(state.appearance ?? .light) { await model.setAppearance($0) },
            options: [(.light, "Light"), (.dark, "Dark")]
          )
          .frame(width: 160)
        }
      }
    }
    accessibility(state)
    if model.supports(.location) {
      DeviceToolsLocationGroup(model: model)
    }
    if model.supports(.terminateApp) {
      DeviceToolsAppGroup(model: model, app: state.foregroundApp)
    }
    if model.supports(.permission), !state.permissions.isEmpty {
      DeviceToolsPermissionsGroup(model: model, permissions: state.permissions, app: state.foregroundApp)
    }
    if model.supports(.push) {
      DeviceToolsPushGroup(model: model, app: state.foregroundApp)
    }
    if model.supports(.openUrl) {
      DeviceToolsURLGroup(model: model)
    }
    if model.supports(.wifi) || model.supports(.mobileData) {
      SettingsGroup("Network") {
        if model.supports(.wifi) {
          SettingsToggleRow("Wi-Fi", isOn: toggle(.wifi, state.wifi))
        }
        if model.supports(.mobileData) {
          SettingsToggleRow("Mobile data", isOn: toggle(.mobileData, state.mobileData))
        }
      }
    }
  }

  @ViewBuilder
  private func accessibility(_ state: DeviceToolsModel.State) -> some View {
    if model.supports(.textSize) || model.supports(.increaseContrast) || model.supports(.reduceMotion) {
      SettingsGroup("Accessibility") {
        if model.supports(.textSize) {
          SettingsRow("Text size", stacked: true) {
            SegmentedControl(
              value: binding(state.textSize ?? .default) { await model.setTextSize($0) },
              options: DeviceToolLabels.textSizes.map { ($0, DeviceToolLabels.textSize($0)) })
          }
        }
        if model.supports(.increaseContrast) {
          SettingsToggleRow("Increase contrast", isOn: toggle(.increaseContrast, state.increaseContrast))
        }
        if model.supports(.reduceMotion) {
          SettingsToggleRow(
            "Reduce motion", description: "Turns every animation scale off.",
            isOn: toggle(.reduceMotion, state.reduceMotion))
        }
      }
    }
  }

  private func binding<V>(_ current: V, set: @escaping @MainActor (V) async -> Void) -> Binding<V> {
    Binding(get: { current }, set: { next in Task { await set(next) } })
  }

  private func toggle(_ action: DeviceToolsModel.Action, _ current: Bool?) -> Binding<Bool> {
    binding(current ?? false) { await model.setToggle(action, $0) }
  }
}
