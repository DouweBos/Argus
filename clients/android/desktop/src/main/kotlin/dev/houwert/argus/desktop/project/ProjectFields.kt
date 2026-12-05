package dev.houwert.argus.desktop.project

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.AccentLink
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon

/** Editable rows of one or more text fields, each with remove, then an Add link. */
@Composable
fun <T> RowsEditor(
  rows: List<T>,
  onChange: (List<T>) -> Unit,
  newRow: () -> T,
  addLabel: String,
  key: (T) -> String,
  fields: @Composable androidx.compose.foundation.layout.RowScope.(row: T, update: (T) -> Unit) -> Unit,
) {
  SettingsItem {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
      for ((index, row) in rows.withIndex()) {
        androidx.compose.runtime.key(key(row)) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              fields(row) { updated -> onChange(rows.toMutableList().also { it[index] = updated }) }
            }
            FlatIconButton(Icon.close, "Remove", size = 28.dp) { onChange(rows.filterIndexed { i, _ -> i != index }) }
          }
        }
      }
      Box(Modifier.padding(top = 2.dp)) { AccentLink(addLabel, size = 13) { onChange(rows + newRow()) } }
    }
  }
}

/** One text field filling its share of a row. */
@Composable
fun androidx.compose.foundation.layout.RowScope.Field(value: String, placeholder: String, mono: Boolean = true, weight: Float = 1f, onChange: (String) -> Unit) {
  Box(Modifier.weight(weight)) {
    ThemedTextField(value, onChange, placeholder, Modifier.fillMaxWidth(), mono = mono, input = if (mono) TextInput.Code else TextInput.Prose)
  }
}
