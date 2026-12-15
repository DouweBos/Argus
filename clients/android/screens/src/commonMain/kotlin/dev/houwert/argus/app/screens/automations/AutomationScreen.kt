package dev.houwert.argus.app.screens.automations

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.ui.automations.AutomationSettingsRows

/**
 * One automation on the phone: the Overview is the screen, its settings pages rows under a
 * Settings section at the foot, each opening its page. The bar keeps the enable switch and Run
 * Now; the rest are in More. Without control the rows only show their values; Memory still opens.
 */
@Composable
fun AutomationScreen(id: String, label: String) {
  val app = LocalAppStore.current
  val store = app.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val automations by store.automations.collectAsState()
  val memoriesById by store.memoriesById.collectAsState()
  val projects by app.host.projects.collectAsState()
  val automation = automations.firstOrNull { it.id == id }
  val name = automation?.name ?: label
  val openPage = { page: AutomationSection -> router.push(Route.AutomationSection(id, name, page.rawValue)) }

  // The name is the page's title in its header, so the bar doesn't repeat it.
  AutomationsScaffold("", actions = { automation?.let { AutomationToolbarActions(it, access) } }) {
    AutomationOverviewBody(
      id, access,
      onUsed = { action, page -> Telemetry.capture(TelemetryEvent.AutomationOverviewUsed(action, page)) },
      openPage = openPage,
      openRun = { run -> router.push(Route.Run(run.id, name)) },
      settings = { detail ->
        val names = projects.associate { it.repoRoot to it.name }
        AutomationSettingsRows(
          summary = { AutomationSections.summary(it, detail, names, memoriesById[id]?.size) },
          canOpen = { access.hasControl || it == AutomationSection.Memory },
          onOpen = openPage,
        )
      },
    )
  }
}
