package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.session.SessionDesktopChrome
import dev.houwert.argus.app.screens.session.SessionScreen
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.sessions.SessionActivity
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.assistant.DesktopAssistant
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.huddles.HuddleButton
import dev.houwert.argus.desktop.onboarding.OnboardingScreen
import dev.houwert.argus.ui.icons.Icon

/** What the route shows in the center: a session, a registered view, a shared screen, or the shell's own. */
@Composable
fun CenterPanel(model: DesktopModel, route: ArgusRoute, modifier: Modifier = Modifier) {
  val states by model.panels.states.collectAsState()
  val registered = model.slots.center(route)
  Box(modifier) { CenterContent(model, route, states) }
}

@Composable
private fun CenterContent(model: DesktopModel, route: ArgusRoute, states: Map<String, PanelState>) {
  val registered = model.slots.center(route)
  when {
    route is ArgusRoute.Session -> key(route.id) {
      val session = model.host.session(route.id)
      val panelOpen = states[PanelModel.key(route.id)]?.open == true
      SessionScreen(
        Route.Session(route.id, session?.let(SessionActivity::title) ?: "Session", session?.repoRoot.orEmpty()),
        SessionDesktopChrome(panelOpen, model::togglePanel) { agentId ->
          HuddleButton(model.huddles, agentId, model.app.deviceName) {
            DesktopTelemetry.capture(DesktopTelemetryEvent.HuddleUsed(it.name.lowercase()))
          }
        },
      )
    }
    registered != null -> key(registered.id) { registered.content(CenterScope(model, route)) }
    route == ArgusRoute.Home -> DesktopHome(model)
    route == ArgusRoute.Assistant -> key(route) {
      ScreenStack(model.router) { DesktopAssistant(model.host) { model.router.push(Route.Run(it, "Run")) } }
    }
    route == ArgusRoute.Onboarding -> OnboardingScreen(model)
    else -> {
      val screen = DesktopRoutes.screen(route)
      if (screen != null) {
        // A new root per route: the stack under it belongs to the screen that pushed it.
        key(route) { ScreenStack(screen, model.router) }
      } else {
        SlotPlaceholder(Icon.desktop, "Not on this platform yet", "This screen hasn't come to Argus for Windows and Linux yet.")
      }
    }
  }
}
