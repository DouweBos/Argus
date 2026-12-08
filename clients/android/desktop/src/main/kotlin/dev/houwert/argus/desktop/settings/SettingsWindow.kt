package dev.houwert.argus.desktop.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.rememberWindowState
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.ui.components.ProvideProjectIcons
import dev.houwert.argus.ui.components.SettingsNavItem
import dev.houwert.argus.ui.theme.ArgusTheme

/** Settings as its own window, as on the Mac: its pages down the side, the one picked beside them. */
@Composable
fun SettingsWindow(model: DesktopModel, route: ArgusRoute.Settings) {
  val page = DesktopSettingsPage.of(route.page)
  val state = rememberWindowState(size = DpSize(860.dp, 620.dp))
  Window(onCloseRequest = { model.settings.value = null }, state = state, title = "Settings") {
    val settings by model.appSettings.settings.collectAsState()
    ArgusTheme(AppSettingsModel.theme(settings)) {
      CompositionLocalProvider(LocalAppStore provides model.app, LocalRouter provides model.router) { ProvideProjectIcons(model.host) {
        LaunchedEffect(Unit) { model.appSettings.load() }
        LaunchedEffect(page) { DesktopTelemetry.capture(DesktopTelemetryEvent.SettingsOpened(page.id)) }
        Row(Modifier.fillMaxSize().background(ArgusTheme.colors.bg)) {
          Column(
            Modifier.width(210.dp).fillMaxHeight().background(ArgusTheme.colors.sidebar).padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
          ) {
            for (entry in DesktopSettingsPage.entries) {
              SettingsNavItem(entry.title, entry.icon, entry == page) { model.settings.value = ArgusRoute.Settings(entry.id) }
            }
          }
          Box(Modifier.weight(1f).fillMaxHeight()) { key(page) { SettingsPageContent(model, page) } }
        }
      } }
    }
  }
}
