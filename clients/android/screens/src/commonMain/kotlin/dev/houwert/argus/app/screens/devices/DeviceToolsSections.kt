package dev.houwert.argus.app.screens.devices

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon as MaterialIcon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.devices.DeviceLocationPreset
import dev.houwert.argus.core.devices.DeviceToolLabels
import dev.houwert.argus.core.devices.DeviceToolsModel
import dev.houwert.argus.kit.protocol.generated.DevicePermission
import dev.houwert.argus.kit.protocol.generated.DevicePermissionChange
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolRequest
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A small button that opens a menu of choices, like the iPhone's Menu. */
@Composable
private fun MenuButton(label: String, enabled: Boolean = true, items: List<Pair<String, () -> Unit>>) {
  var open by remember { mutableStateOf(false) }
  Box {
    Btn(label, tone = ButtonTone.Secondary, small = true, hugs = true, enabled = enabled) { open = true }
    DropdownMenu(open, { open = false }) {
      items.forEach { (title, run) -> DropdownMenuItem({ Text(title) }, { open = false; run() }) }
    }
  }
}

/** The foreground app as a muted id, or why there is none. */
@Composable
private fun ForegroundAppLine(app: String?, modifier: Modifier = Modifier) {
  Text(
    app ?: "No app in the foreground", modifier, color = ArgusTheme.colors.textSecondary,
    style = argusFont(11.5f, mono = app != null), maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
  )
}

@Composable
internal fun LocationGroup(model: DeviceToolsModel, canClear: Boolean, act: ToolAct) {
  var custom by remember { mutableStateOf("") }
  val point = DeviceLocationPreset.parse(custom)
  SettingsGroup(title = "Location") {
    SettingsRow("Preset") {
      MenuButton("Choose", items = DeviceLocationPreset.all.map { p -> p.name to { act { model.setLocation(p.latitude, p.longitude) } } })
    }
    SettingsRow("Custom", stacked = true) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        ThemedTextField(
          custom, { custom = it }, "Latitude, longitude", Modifier.weight(1f), mono = true, input = TextInput.Code,
          onSubmit = { point?.let { (lat, lng) -> act { model.setLocation(lat, lng) } } },
        )
        Btn("Set", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = point != null) {
          point?.let { (lat, lng) -> act { model.setLocation(lat, lng) } }
        }
      }
    }
    if (canClear) {
      SettingsRow("Simulated location", description = "Back to the simulator's default.") {
        Btn("Clear", tone = ButtonTone.Secondary, small = true, hugs = true) {
          act { model.run(DeviceToolRequest(DeviceToolAction.clearLocation)) }
        }
      }
    }
  }
}

@Composable
internal fun AppGroup(model: DeviceToolsModel, app: String?, act: ToolAct) {
  SettingsGroup(title = "App") {
    SettingsItem {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        ForegroundAppLine(app, Modifier.weight(1f))
        Btn("Terminate", tone = ButtonTone.Danger, small = true, hugs = true, enabled = app != null) {
          act { model.run(DeviceToolRequest(DeviceToolAction.terminateApp)) }
        }
        Btn("Relaunch", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = app != null) {
          act { model.run(DeviceToolRequest(DeviceToolAction.relaunchApp)) }
        }
      }
    }
  }
}

private fun permissionIcon(permission: DevicePermission): ImageVector = when (permission) {
  DevicePermission.camera -> Icon.camera
  DevicePermission.microphone -> Icon.mic
  DevicePermission.photos -> Icon.image
  DevicePermission.contacts -> Icon.person
  DevicePermission.calendar -> Icon.clock
  DevicePermission.notifications -> Icon.notification
  else -> Icon.lock
}

@Composable
internal fun PermissionsGroup(model: DeviceToolsModel, permissions: List<DevicePermission>, app: String?, act: ToolAct) {
  val theme = ArgusTheme.colors
  SettingsGroup(title = "Permissions", footer = if (app == null) "Open an app to change its permissions." else null) {
    permissions.forEach { permission ->
      SettingsItem {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
          MaterialIcon(permissionIcon(permission), null, Modifier.size(16.dp), tint = theme.textSecondary)
          Text(DeviceToolLabels.permission(permission), Modifier.weight(1f), color = theme.text, style = argusFont(13))
          MenuButton(
            "Change", enabled = app != null,
            items = listOf(
              "Grant" to { act { model.permission(permission, DevicePermissionChange.grant) } },
              "Revoke" to { act { model.permission(permission, DevicePermissionChange.revoke) } },
              "Reset" to { act { model.permission(permission, DevicePermissionChange.reset) } },
            ),
          )
        }
      }
    }
  }
}

@Composable
internal fun PushGroup(model: DeviceToolsModel, app: String?, act: ToolAct) {
  var payload by remember { mutableStateOf("") }
  SettingsGroup(title = "Notifications", footer = "Plain text becomes the alert; a JSON object is sent as is.") {
    SettingsItem {
      ThemedTextField(payload, { payload = it }, "Message or JSON payload", multiline = true)
      Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        ForegroundAppLine(app, Modifier.weight(1f))
        Btn("Send push", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = app != null && payload.isNotBlank()) {
          act { if (model.push(payload)) payload = "" }
        }
      }
    }
  }
}

@Composable
internal fun UrlGroup(model: DeviceToolsModel, act: ToolAct) {
  var url by remember { mutableStateOf("") }
  val open = { act { if (model.openUrl(url)) url = "" } }
  SettingsGroup(title = "Open URL") {
    SettingsItem {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        ThemedTextField(
          url, { url = it }, "https:// or myapp://", Modifier.weight(1f), mono = true, input = TextInput.Code, onSubmit = open,
        )
        Btn("Open", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = url.isNotBlank(), onClick = open)
      }
    }
  }
}
