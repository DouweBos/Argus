package dev.houwert.argus.ui.teammates

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.teammates.ProjectAutonomy
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.ToggleOption

/** Picks the autonomy that replaces [teammateAutonomy] in [project]; meant as a scope row's detail. */
@Composable
fun ProjectAutonomyChip(
  project: ToggleOption,
  overrides: Map<String, Autonomy>,
  teammateAutonomy: Autonomy?,
  onChange: (Map<String, Autonomy>) -> Unit,
) {
  val options = listOf(PickerOption("", ProjectAutonomy.defaultLabel(teammateAutonomy), "Use this teammate's autonomy")) +
    Autonomy.allRungs.map { PickerOption(it.rawValue, it.label, it.caption) }
  MenuChip(
    "Autonomy in ${project.label}", overrides[project.id]?.rawValue ?: "", options,
    { raw -> onChange(Autonomy.fromRaw(raw)?.let { overrides + (project.id to it) } ?: (overrides - project.id)) },
  )
}
