package dev.houwert.argus.desktop.devicehosts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.screens.settings.EasDeviceHostsGroup
import dev.houwert.argus.kit.protocol.generated.DeviceHost
import dev.houwert.argus.kit.protocol.generated.DeviceHostStatus
import dev.houwert.argus.kit.protocol.generated.DeviceHostTestResult
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsLayout
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** Settings → Device Hosts: the SSH hosts this computer streams devices from, then any EAS hosts. */
@Composable
fun DeviceHostsPage(model: DeviceHostsModel) {
  val hosts by model.hosts.collectAsState()
  val results by model.results.collectAsState()
  val busy by model.busy.collectAsState()
  val scope = rememberCoroutineScope()
  LaunchedEffect(Unit) { model.load() }
  SettingsPage {
    SettingsGroup(
      title = "Device hosts",
      footer = "Stream and drive Android emulators and devices on another Mac or Linux machine with the Android SDK, " +
        "and iOS simulators on another Mac. Argus connects with this computer's SSH config and keys, never prompts " +
        "for a password, and installs its helpers there on first use.",
    ) {
      val list = hosts
      when {
        list == null -> SettingsItem { Loading("Loading device hosts") }
        list.isEmpty() -> SettingsItem {
          Text("No device hosts yet.", color = ArgusTheme.colors.textSecondary, style = argusFont(13))
        }
        else -> list.forEach { entry ->
          DeviceHostRow(
            entry, results[entry.id], entry.id in busy,
            onTest = { scope.launch { model.test(entry) } },
            onRemove = { scope.launch { model.remove(entry) } },
          )
        }
      }
      AddDeviceHostForm(model)
    }
    EasDeviceHostsGroup()
  }
}

@Composable
private fun DeviceHostRow(
  entry: DeviceHost,
  result: DeviceHostTestResult?,
  busy: Boolean,
  onTest: () -> Unit,
  onRemove: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val tone = when (entry.status) {
    DeviceHostStatus.connected -> Tone.Success
    DeviceHostStatus.unreachable -> Tone.Danger
    else -> Tone.Muted
  }
  val message = result?.message ?: entry.error
  val failed = result?.let { !it.ok } ?: (entry.error != null)
  Column(Modifier.fillMaxWidth().padding(SettingsLayout.rowPadding), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
      StatusDot(tone, Modifier.width(16.dp))
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(entry.label, color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
          DeviceHostsModel.targetLine(entry), color = theme.textMuted, style = argusFont(11),
          maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
      }
      Btn("Test", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = !busy, onClick = onTest)
      Btn("Remove", tone = ButtonTone.Danger, small = true, hugs = true, enabled = !busy, onClick = onRemove)
    }
    message?.let { Text(it, color = if (failed) theme.error else theme.textMuted, style = argusFont(12)) }
  }
}

/** A draft host: test it first, or add it straight away. */
@Composable
private fun AddDeviceHostForm(model: DeviceHostsModel) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  var draft by remember { mutableStateOf(DeviceHostsModel.Draft()) }
  var busy by remember { mutableStateOf(false) }
  var result by remember { mutableStateOf<DeviceHostTestResult?>(null) }
  var error by remember { mutableStateOf<String?>(null) }
  val enabled = !busy && draft.canSubmit
  Column(Modifier.fillMaxWidth().padding(SettingsLayout.rowPadding), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      ThemedTextField(draft.target, { draft = draft.copy(target = it) }, "SSH alias or user@host", Modifier.weight(1f), input = TextInput.Code)
      ThemedTextField(draft.port, { draft = draft.copy(port = it) }, "Port", Modifier.width(80.dp), input = TextInput.Code)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      ThemedTextField(draft.identityFile, { draft = draft.copy(identityFile = it) }, "Identity file (optional)", Modifier.weight(1f), input = TextInput.Code)
      ThemedTextField(draft.label, { draft = draft.copy(label = it) }, "Label (optional)", Modifier.weight(1f), input = TextInput.Name)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      Btn("Test Connection", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = enabled) {
        busy = true
        error = null
        scope.launch {
          result = model.testDraft(draft)
          busy = false
        }
      }
      Btn("Add Host", small = true, hugs = true, busy = busy, enabled = enabled) {
        busy = true
        scope.launch {
          error = model.add(draft)
          if (error == null) {
            draft = DeviceHostsModel.Draft()
            result = null
          }
          busy = false
        }
      }
    }
    (error ?: result?.message)?.let {
      Text(it, color = if (error == null && result?.ok == true) theme.textMuted else theme.error, style = argusFont(12))
    }
  }
}
