package dev.houwert.argus.desktop.automations

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.screens.automations.AutomationDraft
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.ui.automations.PageRowIcon
import dev.houwert.argus.ui.automations.automationSectionIcon
import dev.houwert.argus.ui.components.SettingsGroupTitle
import dev.houwert.argus.ui.components.SettingsNavItem
import dev.houwert.argus.ui.icons.Icon

/**
 * The automation's pages down the left: Overview, then its five settings pages, each with what
 * it is set to now, a dot when it holds unsaved changes and the warning icon when it can't be
 * saved. Each row is a route.
 */
@Composable
fun AutomationPageList(id: String, page: AutomationSection?, edit: AutomationDraft, navigate: (ArgusRoute) -> Unit, modifier: Modifier = Modifier) {
  val app = LocalAppStore.current
  val store = app.automations
  val automations by store.automations.collectAsState()
  val runs by store.runs.collectAsState()
  val memoriesById by store.memoriesById.collectAsState()
  val projects by app.host.projects.collectAsState()
  val automation = automations.firstOrNull { it.id == id }
  val runCount = runs.count { it.automationId == id }

  Column(modifier.verticalScroll(rememberScrollState()).padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
    SettingsNavItem(
      "Overview", Icon.automations, page == null,
      value = automation?.let { "${if (it.enabled) "On" else "Paused"} · ${if (runCount == 1) "1 run" else "$runCount runs"}" },
    ) { navigate(ArgusRoute.Automation(id)) }
    SettingsGroupTitle("Settings", Modifier.padding(top = 14.dp, bottom = 4.dp))
    val draft = edit.draft
    val names = projects.associate { it.repoRoot to it.name }
    for (section in AutomationSection.entries) {
      SettingsNavItem(
        AutomationSections.title(section), automationSectionIcon(section), page == section,
        value = draft?.let { AutomationSections.summary(section, it, names, memoriesById[id]?.size) },
        trailing = { PageRowIcon(section, edit.changed(section), edit.invalid(section), showsGlyph = false) },
      ) { navigate(ArgusRoute.AutomationSettings(id, section)) }
    }
  }
}
