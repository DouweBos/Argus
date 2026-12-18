package dev.houwert.argus.desktop.window

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.shell.MainShell
import dev.houwert.argus.desktop.host.appName
import dev.houwert.argus.desktopkit.host.HostSupervisor
import dev.houwert.argus.desktopkit.update.Updater
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** The window: the three-panel shell over the host's status line. */
@Composable
fun DesktopWindowContent(model: DesktopModel) {
  Box(Modifier.mouseHistory(model)) { MainShell(model) { StatusBar(model) } }
}

@Composable
private fun StatusBar(model: DesktopModel) {
  val theme = ArgusTheme.colors
  val state by model.supervisor.state.collectAsState()
  val connection by model.host.connection.collectAsState()
  Row(
    Modifier.fillMaxWidth().height(32.dp).background(theme.surface).padding(horizontal = 12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(statusText(state, connection), style = argusFont(12), color = theme.textMuted)
    Spacer(Modifier.weight(1f))
    UpdateButton(model)
    when (state) {
      is HostSupervisor.State.Failed -> TextButton(model.supervisor::retry, Modifier.pointingHand()) { Text("Try again") }
      is HostSupervisor.State.Locked -> TextButton(model.supervisor::takeOver, Modifier.pointingHand()) { Text("Take over") }
      else -> Unit
    }
  }
}

@Composable
private fun UpdateButton(model: DesktopModel) {
  val theme = ArgusTheme.colors
  when (val update = model.updater.state.collectAsState().value) {
    is Updater.State.Available ->
      TextButton(model.updater::install, Modifier.pointingHand()) { Text("Install Argus ${update.feed.version}") }
    is Updater.State.Downloading -> Text("Downloading Argus ${update.feed.version}", style = argusFont(12), color = theme.textMuted)
    is Updater.State.Failed -> Text(update.message, style = argusFont(12), color = theme.textMuted)
    else -> Unit
  }
}

internal fun statusText(state: HostSupervisor.State, connection: Transport.State): String = when (state) {
  HostSupervisor.State.Idle, HostSupervisor.State.Starting -> "Starting the Argus host"
  HostSupervisor.State.Running -> if (connection == Transport.State.Ready) "Connected" else "Connecting"
  is HostSupervisor.State.Attached -> "Attached to ${state.holder.appName}"
  is HostSupervisor.State.Locked -> "${state.holder.appName} is running on this home"
  is HostSupervisor.State.HolderExited -> "${state.holder.appName} quit"
  HostSupervisor.State.WaitingForHost -> "Waiting for an Argus host"
  is HostSupervisor.State.HandingOver -> "Waiting for ${state.holder.appName} to quit"
  is HostSupervisor.State.Restarting -> "Restarting the Argus host"
  is HostSupervisor.State.Failed -> state.message
  HostSupervisor.State.Stopped -> "Stopped"
}
