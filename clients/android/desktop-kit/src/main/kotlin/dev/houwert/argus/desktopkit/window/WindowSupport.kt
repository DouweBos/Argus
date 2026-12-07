package dev.houwert.argus.desktopkit.window

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.window.ApplicationScope
import androidx.compose.ui.window.FrameWindowScope
import androidx.compose.ui.window.Notification
import androidx.compose.ui.window.Tray
import androidx.compose.ui.window.TrayState
import androidx.compose.ui.window.WindowState
import dev.houwert.argus.desktopkit.platform.PlatformBridge
import java.awt.event.WindowAdapter
import java.awt.event.WindowEvent
import kotlinx.coroutines.flow.debounce

/** The main window's state as it was last time, saved again as it moves and resizes. */
@Composable
fun rememberSavedWindowState(prefs: WindowPrefs): WindowState {
  val state = remember(prefs) { prefs.restore() }
  LaunchedEffect(state) {
    snapshotFlow { Triple(state.size, state.position, state.placement) }
      .debounce(500)
      .collect { prefs.save(state) }
  }
  return state
}

/** Lets the host bring this window forward (`focus_ui`) and tells it when the window has focus. */
@Composable
fun FrameWindowScope.BridgeWindowFocus(bridge: PlatformBridge) {
  DisposableEffect(window) {
    bridge.focusWindow = {
      window.isVisible = true
      window.toFront()
      window.requestFocus()
    }
    val focus = object : WindowAdapter() {
      override fun windowGainedFocus(e: WindowEvent) = bridge.reportForeground(true)
      override fun windowLostFocus(e: WindowEvent) = bridge.reportForeground(false)
    }
    window.addWindowFocusListener(focus)
    onDispose { window.removeWindowFocusListener(focus) }
  }
}

/** The tray icon: "Show [appName]" and "Quit [appName]". */
@Composable
fun ApplicationScope.AppTray(state: TrayState, icon: Painter, appName: String, onShow: () -> Unit, onQuit: () -> Unit) {
  Tray(icon, state = state, tooltip = appName) {
    Item("Show $appName", onClick = onShow)
    Separator()
    Item("Quit $appName", onClick = onQuit)
  }
}

/** Banners through the tray icon, without buttons until a native toast lands. */
fun trayNotifier(tray: TrayState) = PlatformBridge.Notifier { title, body, critical, _, _ ->
  tray.sendNotification(Notification(title, body, if (critical) Notification.Type.Warning else Notification.Type.Info))
}
