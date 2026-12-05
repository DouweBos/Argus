import ArgusCore
import ArgusKit
import SwiftUI

/// The screen reader, text, contrast, motion and colour settings, plus
/// Android's layout bounds. Rows appear only where the device takes them.
struct DeviceToolsAccessibilityGroup: View {
  let model: DeviceToolsModel
  let state: DeviceToolsModel.State

  private static let actions: [DeviceToolsModel.Action] = [
    .screenReader, .textSize, .boldText, .increaseContrast, .reduceMotion,
    .reduceTransparency, .buttonShapes, .invertColors, .colorFilter,
  ]

  var body: some View {
    if Self.actions.contains(where: model.supports) {
      SettingsGroup("Accessibility") {
        if model.supports(.screenReader) {
          SettingsToggleRow(
            DeviceToolLabels.screenReader(model.platform),
            isOn: toggle(.screenReader, state.screenReader))
        }
        if model.supports(.textSize) {
          SettingsRow("Text size", stacked: true) {
            SegmentedControl(
              value: binding(state.textSize ?? .default) { await model.setTextSize($0) },
              options: DeviceToolLabels.textSizes.map { ($0, DeviceToolLabels.textSize($0)) })
          }
        }
        toggleRow("Bold text", .boldText, state.boldText)
        toggleRow("Increase contrast", .increaseContrast, state.increaseContrast)
        if model.supports(.reduceMotion) {
          SettingsToggleRow(
            "Reduce motion", description: DeviceToolLabels.reduceMotionDetail(model.platform),
            isOn: toggle(.reduceMotion, state.reduceMotion))
        }
        toggleRow("Reduce transparency", .reduceTransparency, state.reduceTransparency)
        toggleRow("Button shapes", .buttonShapes, state.buttonShapes)
        toggleRow("Smart invert", .invertColors, state.invertColors)
        if model.supports(.colorFilter) {
          SettingsRow("Color filter") {
            Picker(
              "Color filter",
              selection: binding(state.colorFilter ?? .none) { await model.setColorFilter($0) }
            ) {
              ForEach(DeviceToolLabels.colorFilters, id: \.self) {
                Text(DeviceToolLabels.colorFilter($0)).tag($0)
              }
            }
            .clickable()
          }
        }
      }
    }
    if model.supports(.layoutBounds) {
      SettingsGroup("Debugging") {
        SettingsToggleRow(
          "Show layout bounds", description: "Outlines every view's bounds and margins.",
          isOn: toggle(.layoutBounds, state.layoutBounds))
      }
    }
  }

  @ViewBuilder
  private func toggleRow(_ title: String, _ action: DeviceToolsModel.Action, _ current: Bool?) -> some View {
    if model.supports(action) {
      SettingsToggleRow(title, isOn: toggle(action, current))
    }
  }

  private func binding<V>(_ current: V, set: @escaping @MainActor (V) async -> Void) -> Binding<V> {
    Binding(get: { current }, set: { next in Task { await set(next) } })
  }

  private func toggle(_ action: DeviceToolsModel.Action, _ current: Bool?) -> Binding<Bool> {
    binding(current ?? false) { await model.setToggle(action, $0) }
  }
}
