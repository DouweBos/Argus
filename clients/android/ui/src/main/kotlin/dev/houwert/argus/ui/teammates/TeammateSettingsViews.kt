package dev.houwert.argus.ui.teammates

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.core.teammates.ProjectAutonomy
import dev.houwert.argus.core.teammates.TeammateSettings
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.ui.automations.AutonomyChoices
import dev.houwert.argus.ui.automations.GuardrailFields
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.ScopeListGroup
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsLinkRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.components.ToggleOption
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

fun teammatePageIcon(page: TeammatePage): ImageVector = when (page) {
  is TeammatePage.Chat -> Icon.chat
  TeammatePage.Overview -> Icon.settings
  TeammatePage.Profile -> Icon.person
  TeammatePage.Soul -> Icon.soul
  TeammatePage.Projects -> Icon.folder
  TeammatePage.Autonomy -> Icon.autonomy
  TeammatePage.Duties -> Icon.automations
  TeammatePage.Memory -> Icon.model
}

/** The top of a teammate's settings: who it is, and its on switch (a status without control). */
@Composable
fun TeammateSettingsHeader(
  name: String,
  handle: String,
  tagline: String,
  color: TeammateColor,
  symbol: TeammateSymbol?,
  enabled: Boolean,
  hasControl: Boolean,
  onEnabledChange: (Boolean) -> Unit,
  switchEnabled: Boolean = true,
) {
  val theme = ArgusTheme.colors
  SettingsGroup {
    SettingsItem {
      Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        TeammateAvatar(name, color, teammateAvatar(symbol), size = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text(name, color = theme.text, style = ArgusTheme.typography.headline)
          MutedText(TeammateText.handle(handle))
          if (tagline.isNotBlank()) MutedText(tagline, maxLines = 2)
        }
      }
    }
    if (hasControl) {
      SettingsToggleRow("Enabled", enabled, onEnabledChange, enabled = switchEnabled)
    } else {
      SettingsValueRow("Status", value = if (enabled) "Enabled" else "Paused")
    }
  }
}

/** Its settings pages, grouped: who it is, then the work it does. */
@Composable
fun TeammateSettingsRows(summary: (TeammatePage) -> String?, canOpen: (TeammatePage) -> Boolean, onOpen: (TeammatePage) -> Unit) {
  val groups = listOf(
    "Identity" to listOf(TeammatePage.Profile, TeammatePage.Soul),
    "Work" to listOf(TeammatePage.Projects, TeammatePage.Autonomy, TeammatePage.Duties, TeammatePage.Memory),
  )
  for ((title, pages) in groups) {
    SettingsGroup(title = title) {
      for (page in pages) {
        val label = TeammateSettings.title(page)
        if (canOpen(page)) {
          SettingsLinkRow(label, icon = teammatePageIcon(page), value = summary(page)) { onOpen(page) }
        } else {
          SettingsValueRow(label, icon = teammatePageIcon(page), value = summary(page))
        }
      }
    }
  }
}

/** The projects it looks after, each with the autonomy it has there; Add Projects picks more. */
@Composable
fun TeammateProjectsGroup(
  options: List<ToggleOption>,
  selection: List<String>,
  onSelectionChange: (List<String>) -> Unit,
  overrides: Map<String, Autonomy>,
  teammateAutonomy: Autonomy?,
  onOverridesChange: (Map<String, Autonomy>) -> Unit,
  editable: Boolean,
) {
  ScopeListGroup(
    "Projects", options, selection, onSelectionChange, addLabel = "Add Projects",
    emptyTitle = "No projects", emptyBody = "Add the repos it looks after.", footer = ProjectAutonomy.SCOPE_CAPTION, editable = editable,
  ) { project ->
    if (editable) {
      ProjectAutonomyChip(project, overrides, teammateAutonomy, onOverridesChange)
    } else {
      MutedText(overrides[project.id]?.label ?: ProjectAutonomy.defaultLabel(teammateAutonomy))
    }
  }
}

/** Its autonomy as a ladder of choices, then the guardrails every duty and conversation is held to. */
@Composable
fun TeammateAutonomyContent(
  autonomy: Autonomy?,
  onAutonomyChange: (Autonomy?) -> Unit,
  guardrails: RemoteAutomationGuardrails,
  onGuardrailsChange: (RemoteAutomationGuardrails) -> Unit,
  editable: Boolean,
) {
  AutonomyChoices(
    autonomy, onAutonomyChange,
    footer = "A ceiling over every duty and the conversation; the computer's own cap still applies. A project can replace it under Projects.",
    enabled = editable,
  )
  if (editable) SettingsGroup(title = "Guardrails") { SettingsItem { GuardrailFields(guardrails, onGuardrailsChange) } }
}
