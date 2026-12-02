package dev.houwert.argus.ui.teammates

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.teammates.ProjectAutonomy
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.ToggleOption
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** One row per project in scope, each picking an autonomy that replaces [teammateAutonomy] there. */
@Composable
fun ProjectAutonomyList(
  projects: List<ToggleOption>,
  overrides: Map<String, Autonomy>,
  teammateAutonomy: Autonomy?,
  onChange: (Map<String, Autonomy>) -> Unit,
) {
  val theme = ArgusTheme.colors
  val options = listOf(PickerOption("", ProjectAutonomy.defaultLabel(teammateAutonomy), "Use this teammate's autonomy")) +
    Autonomy.allRungs.map { PickerOption(it.rawValue, it.label, it.caption) }
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
    for (project in projects) {
      Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        if (project.icon != null) Icon(project.icon, null, Modifier.size(20.dp), tint = theme.textSecondary)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
          Text(project.label, color = theme.text, style = argusFont(15), maxLines = 1, overflow = TextOverflow.Ellipsis)
          if (project.hint != null) MutedText(project.hint, maxLines = 1)
        }
        MenuChip(
          "Autonomy in ${project.label}", overrides[project.id]?.rawValue ?: "", options,
          { raw -> onChange(Autonomy.fromRaw(raw)?.let { overrides + (project.id to it) } ?: (overrides - project.id)) },
        )
      }
    }
  }
}
