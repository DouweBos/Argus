package dev.houwert.argus.desktop

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.window.ApplicationScope
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberTrayState
import dev.houwert.argus.desktop.window.DesktopMenuBar
import dev.houwert.argus.desktop.runtime.RuntimeSetup
import dev.houwert.argus.desktop.window.DesktopWindowContent
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.ui.imageeditor.ImageEditorEvents
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.settings.AppSettingsModel
import dev.houwert.argus.desktop.settings.SettingsWindow
import dev.houwert.argus.desktopkit.browser.DevToolsWindows
import dev.houwert.argus.desktopkit.host.HostSupervisor
import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.desktopkit.platform.PlatformBridge
import dev.houwert.argus.desktopkit.update.Updater
import dev.houwert.argus.desktopkit.window.AppTray
import dev.houwert.argus.desktopkit.window.BridgeWindowFocus
import dev.houwert.argus.desktopkit.window.WindowPrefs
import dev.houwert.argus.desktopkit.window.rememberSavedWindowState
import dev.houwert.argus.desktopkit.window.trayNotifier
import dev.houwert.argus.ui.components.ProvideProjectIcons
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.MainScope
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
  val windowState = rememberSavedWindowState(remember { WindowPrefs(DesktopConfig.WINDOW_PREFS_NODE) })
  val model = remember {
    val bridge = PlatformBridge(scope, DesktopConfig.APP_NAME, trayNotifier(tray), dryOpen = DesktopConfig.dryOpen)
    val updater = Updater(
      scope, DesktopConfig.version, DesktopConfig.build, DesktopConfig.feedUrl, DesktopConfig.APP_NAME,
      kind = Updater.installKind(dev = DesktopConfig.isDev),
    )
    DesktopModel(scope, supervisor, bridge, updater)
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
    ImageEditorEvents.sink = {
      DesktopTelemetry.capture(DesktopTelemetryEvent.ImageEdited(it.done, it.marksBucket, it.cropped, it.rotated, it.redacted, it.drew))
    }
    DesktopTelemetry.capture(DesktopTelemetryEvent.Launched(DesktopShell.os.name.lowercase(), DesktopConfig.install))
    model.start()
  }

  DevToolsWindows.Windows()

  AppTray(
    tray, rememberVectorPainter(Icon.terminal), DesktopConfig.APP_NAME,
    onShow = {
      DesktopTelemetry.capture(DesktopTelemetryEvent.TrayUsed("show"))
      model.bridge.focusWindow()
    },
    onQuit = {
      DesktopTelemetry.capture(DesktopTelemetryEvent.TrayUsed("quit"))
      quit("tray")
    },
  )

  Window(onCloseRequest = { quit("window") }, state = windowState, title = DesktopConfig.APP_NAME) {
    BridgeWindowFocus(model.bridge)
    DesktopMenuBar(model) { quit("menu") }
    val settings by model.appSettings.settings.collectAsState()
    ArgusTheme(AppSettingsModel.theme(settings)) { ProvideProjectIcons(model.host) { DesktopWindowContent(model) } }
  }
  model.settings.collectAsState().value?.let { SettingsWindow(model, it) }
}
