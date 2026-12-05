package dev.houwert.argus.app.screens.devices

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.devices.DeviceToolLabels
import dev.houwert.argus.core.devices.DeviceToolsModel
import dev.houwert.argus.kit.protocol.generated.DeviceAppearance
import dev.houwert.argus.kit.protocol.generated.DeviceTextSize
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolState
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.SegmentedControl
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.TitleBar
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** Runs one action at a time; a tap while another runs is dropped. */
internal typealias ToolAct = (suspend () -> Unit) -> Unit

/** Device Tools over a device's live screen: the iPhone's sheet, section for section. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DeviceToolsSheet(model: DeviceToolsModel, saver: ScreenshotSaver?, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    containerColor = theme.bg,
    contentColor = theme.text,
  ) {
    Column(Modifier.imePadding()) {
      TitleBar("Device Tools", actions = { IconBtn(Icon.close, "Done", onClick = onDismiss) })
      DeviceToolsPanel(model, saver)
    }
  }
}

@Composable
fun DeviceToolsPanel(model: DeviceToolsModel, saver: ScreenshotSaver?) {
  val theme = ArgusTheme.colors
  val state by model.state.collectAsState()
  val running by model.running.collectAsState()
  val error by model.error.collectAsState()
  val notice by model.notice.collectAsState()
  val scope = rememberCoroutineScope()
  val act: ToolAct = { block -> if (running == null) scope.launch { block() } }
  LaunchedEffect(model) { model.load() }

  Column(
    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
    verticalArrangement = Arrangement.spacedBy(18.dp),
  ) {
    val message = error ?: notice
    if (message != null) {
      Text(message, color = if (error != null) theme.error else theme.textSecondary, style = argusFont(12))
    }
    val current = state ?: return@Column
    val has = { action: DeviceToolAction -> action in current.supported }

    HardwareGroup(model, saver)

    if (has(DeviceToolAction.appearance)) {
      SettingsGroup(title = "Appearance") {
        SettingsRow("Theme") {
          SegmentedControl(
            current.appearance ?: DeviceAppearance.light,
            listOf(DeviceAppearance.light to "Light", DeviceAppearance.dark to "Dark"),
            Modifier.width(160.dp),
          ) { value -> act { model.setAppearance(value) } }
        }
      }
    }
    AccessibilityGroup(model, current, has, act)
    if (has(DeviceToolAction.location)) LocationGroup(model, has(DeviceToolAction.clearLocation), act)
    if (has(DeviceToolAction.terminateApp)) AppGroup(model, current.foregroundApp, act)
    if (has(DeviceToolAction.permission) && current.permissions.isNotEmpty()) {
      PermissionsGroup(model, current.permissions, current.foregroundApp, act)
    }
    if (has(DeviceToolAction.push)) PushGroup(model, current.foregroundApp, act)
    if (has(DeviceToolAction.openUrl)) UrlGroup(model, act)
    if (has(DeviceToolAction.wifi) || has(DeviceToolAction.mobileData)) {
      SettingsGroup(title = "Network") {
        if (has(DeviceToolAction.wifi)) {
          SettingsToggleRow("Wi-Fi", current.wifi == true, { on -> act { model.setToggle(DeviceToolAction.wifi, on) } })
        }
        if (has(DeviceToolAction.mobileData)) {
          SettingsToggleRow(
            "Mobile data", current.mobileData == true, { on -> act { model.setToggle(DeviceToolAction.mobileData, on) } },
          )
        }
      }
    }
  }
}

@Composable
private fun AccessibilityGroup(
  model: DeviceToolsModel,
  state: DeviceToolState,
  has: (DeviceToolAction) -> Boolean,
  act: (suspend () -> Unit) -> Unit,
) {
  if (!has(DeviceToolAction.textSize) && !has(DeviceToolAction.increaseContrast) && !has(DeviceToolAction.reduceMotion)) return
  SettingsGroup(title = "Accessibility") {
    if (has(DeviceToolAction.textSize)) {
      SettingsRow("Text size", stacked = true) {
        SegmentedControl(
          state.textSize ?: DeviceTextSize.default,
          DeviceToolLabels.textSizes.map { it to DeviceToolLabels.textSize(it) },
        ) { size -> act { model.setTextSize(size) } }
      }
    }
    if (has(DeviceToolAction.increaseContrast)) {
      SettingsToggleRow(
        "Increase contrast", state.increaseContrast == true,
        { on -> act { model.setToggle(DeviceToolAction.increaseContrast, on) } },
      )
    }
    if (has(DeviceToolAction.reduceMotion)) {
      SettingsToggleRow(
        "Reduce motion", state.reduceMotion == true, { on -> act { model.setToggle(DeviceToolAction.reduceMotion, on) } },
        description = "Turns every animation scale off.",
      )
    }
  }
}
