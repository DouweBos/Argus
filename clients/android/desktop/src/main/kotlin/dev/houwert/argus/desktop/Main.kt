package dev.houwert.argus.desktop

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.window.ApplicationScope
import androidx.compose.ui.window.Notification
import androidx.compose.ui.window.Tray
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberTrayState
import dev.houwert.argus.desktop.window.DesktopMenuBar
import dev.houwert.argus.desktop.host.HostSupervisor
import dev.houwert.argus.desktop.platform.PlatformBridge
import dev.houwert.argus.desktop.runtime.RuntimeSetup
import dev.houwert.argus.desktop.runtime.browser.DevToolsWindows
import dev.houwert.argus.desktop.update.Updater
import dev.houwert.argus.desktop.window.DesktopWindowContent
import dev.houwert.argus.desktop.window.WindowPrefs
import dev.houwert.argus.desktop.platform.DesktopShell
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.settings.AppSettingsModel
import dev.houwert.argus.desktop.settings.SettingsWindow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import java.awt.event.WindowAdapter
import java.awt.event.WindowEvent
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

fun main() {
  val scope = MainScope()
  RuntimeSetup.install()
  val supervisor = HostSupervisor(DesktopConfig.hostConfiguration(), scope)
  application { ArgusDesktop(scope, supervisor) }
}

@Composable
private fun ApplicationScope.ArgusDesktop(scope: kotlinx.coroutines.CoroutineScope, supervisor: HostSupervisor) {
  val tray = rememberTrayState()
  val windowPrefs = remember { WindowPrefs() }
  val windowState = remember { windowPrefs.restore() }
  val model = remember {
    // Notifications without buttons until the native toast lands; a click on the banner still answers.
    val notifier = PlatformBridge.Notifier { title, body, critical, _, _ ->
      tray.sendNotification(Notification(title, body, if (critical) Notification.Type.Warning else Notification.Type.Info))
    }
    val updater = Updater(scope, DesktopConfig.version, DesktopConfig.build, DesktopConfig.channel)
    DesktopModel(scope, supervisor, PlatformBridge(scope, notifier), updater)
  }
  fun quit(via: String) {
    runBlocking {
      DesktopTelemetry.captureNow(DesktopTelemetryEvent.Quit(via))
      model.shutdown()
    }
    RuntimeSetup.shutdown()
    exitApplication()
  }
  LaunchedEffect(model) {
    model.updater.quit = { quit("update") }
    DesktopTelemetry.capture(DesktopTelemetryEvent.Launched(DesktopShell.os.name.lowercase(), DesktopConfig.install))
    model.start()
  }

  DevToolsWindows.Windows()

  Tray(rememberVectorPainter(Icon.terminal), state = tray, tooltip = "Argus") {
    Item("Show Argus", onClick = {
      DesktopTelemetry.capture(DesktopTelemetryEvent.TrayUsed("show"))
      model.bridge.focusWindow()
    })
    Separator()
    Item("Quit Argus", onClick = {
      DesktopTelemetry.capture(DesktopTelemetryEvent.TrayUsed("quit"))
      quit("tray")
    })
  }

  Window(onCloseRequest = { quit("window") }, state = windowState, title = "Argus") {
    DisposableEffect(window) {
      model.bridge.focusWindow = {
        window.isVisible = true
        window.toFront()
        window.requestFocus()
      }
      val focus = object : WindowAdapter() {
        override fun windowGainedFocus(e: WindowEvent) = model.bridge.reportForeground(true)
        override fun windowLostFocus(e: WindowEvent) = model.bridge.reportForeground(false)
      }
      window.addWindowFocusListener(focus)
      onDispose { window.removeWindowFocusListener(focus) }
    }
    LaunchedEffect(windowState) {
      snapshotFlow { Triple(windowState.size, windowState.position, windowState.placement) }
        .debounce(500)
        .collect { windowPrefs.save(windowState) }
    }
    DesktopMenuBar(model) { quit("menu") }
    val settings by model.appSettings.settings.collectAsState()
    ArgusTheme(AppSettingsModel.theme(settings)) { DesktopWindowContent(model) }
  }
  model.settings.collectAsState().value?.let { SettingsWindow(model, it) }
}
