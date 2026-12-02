package dev.houwert.argus.ui.automations

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.ui.components.SettingsChoiceRow
import dev.houwert.argus.ui.components.SettingsGroup

/** The autonomy ladder as a single choice: Inherit, then each rung with what it lets a run do. */
@Composable
fun AutonomyChoices(
  selected: Autonomy?,
  onSelect: (Autonomy?) -> Unit,
  modifier: Modifier = Modifier,
  footer: String? = null,
  inheritCaption: String = "Use the computer's default.",
  enabled: Boolean = true,
) {
  SettingsGroup(modifier, title = "Autonomy", footer = footer) {
    SettingsChoiceRow("Inherit", selected == null, description = inheritCaption, enabled = enabled) { onSelect(null) }
    for (rung in Autonomy.allRungs) {
      SettingsChoiceRow(rung.label, selected == rung, description = rung.caption, enabled = enabled) { onSelect(rung) }
    }
  }
}
