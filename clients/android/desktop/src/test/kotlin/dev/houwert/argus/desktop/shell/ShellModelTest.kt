package dev.houwert.argus.desktop.shell

import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.routing.PullRequestRouteTab
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ShellModelTest {
  private fun destination(route: Route) = DesktopRoutes.destination(route) { if (it == "a1") "s1" else null }

  @Test
  fun pushesWithAWindowRouteNavigateTheWindow() {
    assertEquals(DesktopDestination.Window(ArgusRoute.Session("s1", "a1")), destination(Route.Agent("a1", "Agent")))
    assertEquals(DesktopDestination.Stack, destination(Route.Agent("unknown", "Agent")))
    assertEquals(DesktopDestination.Window(ArgusRoute.SessionGit("s", GitRoute.Working)), destination(Route.Changes("s", "x")))
    assertEquals(DesktopDestination.Window(ArgusRoute.SessionCode("s", "a.kt", 3)), destination(Route.File("s", "a.kt", 3, "link")))
    assertEquals(DesktopDestination.RuntimeTab("terminal", "t1"), destination(Route.Terminal("t1", "zsh")))
    assertEquals(DesktopDestination.NewSession("/r"), destination(Route.NewSession("/r")))
    assertEquals(
      // An old section opens the page now holding it.
      DesktopDestination.Window(ArgusRoute.AutomationSettings("a", AutomationSection.Schedule)),
      destination(Route.AutomationSection("a", "A", "trigger")),
    )
    assertEquals(DesktopDestination.Window(ArgusRoute.Teammate("t", TeammatePage.Memory)), destination(Route.TeammateMemory("t", "T")))
    assertEquals(DesktopDestination.Window(ArgusRoute.Settings("agents")), destination(Route.SettingsPage("agents")))
    assertEquals(DesktopDestination.Stack, destination(Route.AutomationEditor(null, "New")))
  }

  @Test
  fun screenRoutesRoundTripThroughTheWindow() {
    val routes = listOf(
      ArgusRoute.Automations, ArgusRoute.Inbox(), ArgusRoute.QuickRun(), ArgusRoute.Teammates, ArgusRoute.Skills,
      ArgusRoute.Blueprints, ArgusRoute.UsagePrices, ArgusRoute.Teammate("t", TeammatePage.Soul),
      ArgusRoute.PullRequest("o/r", 7, PullRequestRouteTab.Checks, 91, 7), ArgusRoute.PullRequest("o/r", 7, PullRequestRouteTab.Checks, 91),
    )
    for (route in routes) {
      val screen = DesktopRoutes.screen(route) ?: error("no screen for $route")
      assertEquals(DesktopDestination.Window(route), destination(screen), "$route")
    }
    assertNull(DesktopRoutes.screen(ArgusRoute.Home))
    assertNull(DesktopRoutes.screen(ArgusRoute.Session("s")))
  }

  @Test
  fun historyGoesBackAndForwardAndForgets() {
    val history = NavigationHistory(ArgusRoute.Home)
    history.push(ArgusRoute.Agents)
    history.push(ArgusRoute.Agents)
    history.push(ArgusRoute.Session("s"))
    assertTrue(history.goBack())
    assertEquals(ArgusRoute.Agents, history.current.value)
    assertTrue(history.goForward())
    history.forget({ it.sessionId == "s" })
    assertEquals(ArgusRoute.Agents, history.current.value)
    assertFalse(history.canGoForward.value)
    assertTrue(history.goBack())
    assertFalse(history.goBack())
  }

  @Test
  fun panelsKeepTheirTabsPerSessionAndCloseWithTheLast() {
    val prefs = Preferences(InMemoryKeyValueStore())
    val panels = PanelModel(prefs)
    val terminal = PanelTabRef("terminal", PanelTabRef.FRESH + "1")
    panels.open("s", PanelTabRef("browser"))
    panels.open("s", terminal)
    assertEquals(terminal.key, panels.state("s").selected)
    panels.replace("s", terminal, PanelTabRef("terminal", "pty1"))
    assertEquals("terminal:pty1", panels.state("s").selected)
    assertFalse(panels.state(null).open)
    // Kept across launches.
    assertEquals(2, PanelModel(prefs).state("s").tabs.size)
    panels.close("s", PanelTabRef("terminal", "pty1"))
    assertEquals("browser", panels.state("s").selected)
    panels.close("s", PanelTabRef("browser"))
    assertFalse(panels.state("s").open)
  }
}
