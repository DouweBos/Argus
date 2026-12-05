package dev.houwert.argus.app.screens.devices

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.devices.DeviceToolLabels
import dev.houwert.argus.core.devices.DeviceToolsModel
import dev.houwert.argus.kit.protocol.generated.DeviceColorFilter
import dev.houwert.argus.kit.protocol.generated.DeviceTextSize
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolState
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.SegmentedControl
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow

private val accessibilityActions = listOf(
  DeviceToolAction.screenReader, DeviceToolAction.textSize, DeviceToolAction.boldText, DeviceToolAction.increaseContrast,
  DeviceToolAction.reduceMotion, DeviceToolAction.reduceTransparency, DeviceToolAction.buttonShapes,
  DeviceToolAction.invertColors, DeviceToolAction.colorFilter,
)

/** Screen reader, text, contrast, motion and colour settings, plus Android's layout bounds. */
@Composable
internal fun AccessibilityGroup(
  model: DeviceToolsModel,
  state: DeviceToolState,
  has: (DeviceToolAction) -> Boolean,
  act: ToolAct,
) {
  @Composable
  fun toggle(title: String, action: DeviceToolAction, current: Boolean?, description: String? = null) {
    if (has(action)) {
      SettingsToggleRow(title, current == true, { on -> act { model.setToggle(action, on) } }, description = description)
    }
  }

  if (accessibilityActions.any(has)) {
    SettingsGroup(title = "Accessibility") {
      toggle(DeviceToolLabels.screenReader(model.platform), DeviceToolAction.screenReader, state.screenReader)
      if (has(DeviceToolAction.textSize)) {
        SettingsRow("Text size", stacked = true) {
          SegmentedControl(
            state.textSize ?: DeviceTextSize.default,
            DeviceToolLabels.textSizes.map { it to DeviceToolLabels.textSize(it) },
          ) { size -> act { model.setTextSize(size) } }
        }
      }
      toggle("Bold text", DeviceToolAction.boldText, state.boldText)
      toggle("Increase contrast", DeviceToolAction.increaseContrast, state.increaseContrast)
      toggle(
        "Reduce motion", DeviceToolAction.reduceMotion, state.reduceMotion,
        DeviceToolLabels.reduceMotionDetail(model.platform),
      )
      toggle("Reduce transparency", DeviceToolAction.reduceTransparency, state.reduceTransparency)
      toggle("Button shapes", DeviceToolAction.buttonShapes, state.buttonShapes)
      toggle("Smart invert", DeviceToolAction.invertColors, state.invertColors)
      if (has(DeviceToolAction.colorFilter)) {
        SettingsRow("Color filter") {
          MenuChip(
            "Color filter",
            state.colorFilter ?: DeviceColorFilter.none,
            DeviceToolLabels.colorFilters.map { PickerOption(it, DeviceToolLabels.colorFilter(it)) },
            { filter -> act { model.setColorFilter(filter) } },
          )
        }
      }
    }
  }
  if (has(DeviceToolAction.layoutBounds)) {
    SettingsGroup(title = "Debugging") {
      toggle(
        "Show layout bounds", DeviceToolAction.layoutBounds, state.layoutBounds,
        "Outlines every view's bounds and margins.",
      )
    }
  }
}
