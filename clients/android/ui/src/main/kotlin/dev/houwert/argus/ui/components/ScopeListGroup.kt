package dev.houwert.argus.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.icons.Icon

/**
 * What's in scope, one row each with a remove button, and [addLabel] beside the title opening a
 * [ChecklistSheet] of the rest. [options] holds every known item; [selection] keeps its order.
 * Not [editable] drops the remove and add controls.
 */
@Composable
fun ScopeListGroup(
  title: String,
  options: List<ToggleOption>,
  selection: List<String>,
  onSelectionChange: (List<String>) -> Unit,
  addLabel: String,
  emptyTitle: String,
  emptyBody: String,
  modifier: Modifier = Modifier,
  footer: String? = null,
  editable: Boolean = true,
  trailing: (@Composable (ToggleOption) -> Unit)? = null,
) {
  var adding by rememberSaveable { mutableStateOf(false) }
  val picked = selection.mapNotNull { id -> options.firstOrNull { it.id == id } }
  val remaining = options.filter { it.id !in selection }
  SettingsGroup(
    modifier,
    title = title,
    footer = footer,
    accessory = if (editable && remaining.isNotEmpty()) {
      { SettingsHeaderButton(addLabel, icon = Icon.plus) { adding = true } }
    } else {
      null
    },
  ) {
    if (picked.isEmpty()) SettingsEmptyItem(emptyTitle, emptyBody)
    for (item in picked) {
      SettingsItemRow(
        item.label, icon = item.icon, hint = item.hint,
        onRemove = if (editable) ({ onSelectionChange(selection.filter { it != item.id }) }) else null,
        trailing = trailing?.let { { it(item) } },
      )
    }
  }
  if (adding) {
    ChecklistSheet(
      addLabel, remaining,
      onConfirm = { added ->
        onSelectionChange(selection + added.filter { it !in selection })
        adding = false
      },
      onDismiss = { adding = false },
    )
  }
}
