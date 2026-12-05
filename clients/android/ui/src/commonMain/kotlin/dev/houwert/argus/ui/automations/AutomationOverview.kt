package dev.houwert.argus.ui.automations

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.AutomationCalibration
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SettingsEmptyItem
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsLinkRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/**
 * The top of an automation's overview: its name and what it does, when it runs, the enable
 * switch (a status without control), and [actions] such as Run Now.
 */
@Composable
fun AutomationOverviewHeader(
  name: String,
  description: String,
  trigger: String,
  nextRun: String?,
  enabled: Boolean,
  hasControl: Boolean,
  onEnabledChange: (Boolean) -> Unit,
  switchEnabled: Boolean = true,
  actions: (@Composable () -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  SettingsGroup {
    SettingsItem {
      Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(name, color = theme.text, style = ArgusTheme.typography.headline)
        if (description.isNotBlank()) MutedText(description, maxLines = 3)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
          Icon(Icon.clock, null, Modifier.size(14.dp), tint = theme.textSecondary)
          MutedText(listOfNotNull(trigger, nextRun?.let { "next $it" }).joinToString(" · "), maxLines = 1)
        }
        actions?.invoke()
      }
    }
    if (hasControl) {
      SettingsToggleRow("Enabled", enabled, onEnabledChange, enabled = switchEnabled)
    } else {
      SettingsValueRow("Status", value = if (enabled) "Enabled" else "Paused")
    }
  }
}

/** How often its proposals were kept versus dismissed; nothing until it has proposed something. */
@Composable
fun AutomationTrackRecord(calibration: AutomationCalibration?) {
  if (calibration == null || calibration.sample <= 0) return
  SettingsGroup(title = "Track record") { SettingsItem { CalibrationStats(calibration) } }
}

/** The settings pages in the groups the overview lists them in. */
object AutomationOverviewGroups {
  val groups: List<Pair<String, List<AutomationSection>>> = listOf(
    "Basics" to listOf(AutomationSection.General, AutomationSection.Trigger, AutomationSection.Playbook),
    "Scope" to listOf(AutomationSection.Projects, AutomationSection.Sources),
    "Behaviour" to listOf(
      AutomationSection.Autonomy, AutomationSection.Model, AutomationSection.Reporting, AutomationSection.Start, AutomationSection.Memory,
    ),
  )
}

/**
 * One row per settings page in [visible]: icon, title, its current value and a chevron. A page
 * [canOpen] refuses shows its value without opening.
 */
@Composable
fun AutomationSectionRows(
  visible: List<AutomationSection>,
  summary: (AutomationSection) -> String?,
  canOpen: (AutomationSection) -> Boolean,
  onOpen: (AutomationSection) -> Unit,
) {
  for ((title, sections) in AutomationOverviewGroups.groups) {
    val shown = sections.filter { it in visible }
    if (shown.isEmpty()) continue
    SettingsGroup(title = title) {
      for (section in shown) {
        val label = AutomationSections.title(section)
        val icon = automationSectionIcon(section)
        if (canOpen(section)) {
          SettingsLinkRow(label, icon = icon, value = summary(section)) { onOpen(section) }
        } else {
          SettingsValueRow(label, icon = icon, value = summary(section))
        }
      }
    }
  }
}

/** Its newest runs, each opening its report. */
@Composable
fun AutomationRecentRuns(runs: List<RemoteAutomationRun>, hasControl: Boolean, onOpen: (RemoteAutomationRun) -> Unit) {
  SettingsGroup(title = "Recent runs") {
    if (runs.isEmpty()) {
      SettingsEmptyItem(
        "Never run",
        if (hasControl) "Press Run now to see what it does." else "This device can watch automations but not start them.",
      )
    }
    for (run in runs) RunRow(run, onClick = { onOpen(run) })
  }
}
