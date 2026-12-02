package dev.houwert.argus.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * Pick several of [options] to add in one go: a checkmark per row, search once the list is long,
 * Select All / Clear. Nothing changes until [confirmLabel]; Cancel drops the picks.
 */
@Composable
fun ChecklistSheet(
  title: String,
  options: List<ToggleOption>,
  onConfirm: (List<String>) -> Unit,
  onDismiss: () -> Unit,
  confirmLabel: String = "Add",
  emptyMessage: String = "Nothing left to add.",
) {
  var picked by rememberSaveable { mutableStateOf(emptyList<String>()) }
  FormSheet(title, onDismiss, confirmLabel = confirmLabel, confirmEnabled = picked.isNotEmpty(), onConfirm = { onConfirm(picked) }) {
    ChecklistPicker(options, picked, { picked = it }, emptyMessage = emptyMessage)
  }
}

/** The body of a [ChecklistSheet], on its own so a page or the gallery can show it in place. */
@Composable
fun ChecklistPicker(
  options: List<ToggleOption>,
  selection: List<String>,
  onSelectionChange: (List<String>) -> Unit,
  modifier: Modifier = Modifier,
  emptyMessage: String = "Nothing left to add.",
  searchThreshold: Int = ChecklistMath.SEARCH_THRESHOLD,
) {
  val theme = ArgusTheme.colors
  var query by rememberSaveable { mutableStateOf("") }
  val shown = ChecklistMath.filter(options, query)
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
    if (options.size > searchThreshold) ThemedTextField(query, { query = it }, "Search", input = TextInput.Code)
    if (shown.isNotEmpty()) {
      Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        val ids = shown.map { it.id }
        val all = ids.all { it in selection }
        Text("${selection.size} selected", Modifier.weight(1f), color = theme.textMuted, style = argusFont(13))
        AccentLink(if (all) "Clear" else "Select All", size = 13) { onSelectionChange(ChecklistMath.toggleAll(selection, ids)) }
      }
    }
    SettingsGroup {
      when {
        options.isEmpty() -> SettingsItem { MutedText(emptyMessage) }
        shown.isEmpty() -> SettingsItem { MutedText("Nothing matches “$query”.") }
        else -> for (option in shown) {
          ChecklistRow(option, option.id in selection) { onSelectionChange(ToggleListMath.toggled(selection, option.id, it)) }
        }
      }
    }
  }
}

@Composable
private fun ChecklistRow(option: ToggleOption, checked: Boolean, onChange: (Boolean) -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .argusToggleable(checked, interaction, role = Role.Checkbox, onValueChange = onChange)
      .background(if (interaction.pressed) theme.bgHover else Color.Transparent)
      .padding(SettingsLayout.rowPadding),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (option.icon != null) SettingsRowIcon(option.icon)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
      Text(option.label, color = theme.text, style = argusFont(15), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (option.hint != null) Text(option.hint, color = theme.textMuted, style = argusFont(12), maxLines = 1)
    }
    Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) {
      if (checked) Icon(Icon.check, null, Modifier.size(20.dp), tint = theme.accent)
    }
  }
}

object ChecklistMath {
  /** Lists longer than this get a search field. */
  const val SEARCH_THRESHOLD = 8

  fun filter(options: List<ToggleOption>, query: String): List<ToggleOption> {
    val q = query.trim()
    if (q.isEmpty()) return options
    return options.filter { it.label.contains(q, ignoreCase = true) || it.id.contains(q, ignoreCase = true) }
  }

  /** Clear when every one of [ids] is picked, else pick the rest of them; picks outside [ids] stay. */
  fun toggleAll(selection: List<String>, ids: List<String>): List<String> =
    if (ids.all { it in selection }) selection.filter { it !in ids } else selection + ids.filter { it !in selection }
}
