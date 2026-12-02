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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * One option of a single choice made in a [SettingsGroup]: icon, title, a caption saying what it
 * means, and a checkmark on the picked one. The whole row is the target.
 */
@Composable
fun SettingsChoiceRow(
  title: String,
  selected: Boolean,
  modifier: Modifier = Modifier,
  description: String? = null,
  icon: ImageVector? = null,
  enabled: Boolean = true,
  onClick: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    modifier
      .fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .argusClickable(interaction, enabled, role = Role.RadioButton, label = title, onClick = onClick)
      .semantics { this.selected = selected }
      .background(if (interaction.pressed) theme.bgHover else Color.Transparent)
      .alpha(if (enabled) 1f else 0.5f)
      .padding(SettingsLayout.rowPadding),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) SettingsRowIcon(icon)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(title, color = theme.text, style = argusFont(15))
      if (!description.isNullOrEmpty()) Text(description, color = theme.textSecondary, style = argusFont(12.5f))
    }
    Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) {
      if (selected) Icon(Icon.check, null, Modifier.size(20.dp), tint = theme.accent)
    }
  }
}

/**
 * One item of a picked list (a project in scope, a source): icon, title and hint, an optional
 * [trailing] control, and a remove button when [onRemove] is set.
 */
@Composable
fun SettingsItemRow(
  title: String,
  modifier: Modifier = Modifier,
  icon: ImageVector? = null,
  hint: String? = null,
  removeLabel: String = "Remove $title",
  onRemove: (() -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  Row(
    modifier
      .fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .padding(start = 14.dp, end = if (onRemove != null) 2.dp else 14.dp, top = 4.dp, bottom = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) SettingsRowIcon(icon)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
      Text(title, color = theme.text, style = argusFont(15), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (hint != null) Text(hint, color = theme.textMuted, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    trailing?.invoke()
    if (onRemove != null) IconBtn(Icon.close, removeLabel, size = 16.dp, tint = theme.textMuted, onClick = onRemove)
  }
}

/** A row whose value is shown but can't be opened: a monitor device's view of a setting. */
@Composable
fun SettingsValueRow(title: String, modifier: Modifier = Modifier, icon: ImageVector? = null, value: String? = null) {
  val theme = ArgusTheme.colors
  Row(
    modifier.fillMaxWidth().heightIn(min = ArgusMetrics.minTouchTarget).padding(SettingsLayout.rowPadding),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) SettingsRowIcon(icon)
    Text(title, Modifier.weight(1f), color = theme.text, style = argusFont(15))
    if (value != null) {
      Text(value, Modifier.widthIn(max = 200.dp), color = theme.textSecondary, style = argusFont(15), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
  }
}

/** A group's empty state: what belongs here and how to add it, inside the group's surface. */
@Composable
fun SettingsEmptyItem(title: String, body: String, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  SettingsItem(modifier) {
    Column(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
      Text(title, color = theme.text, style = argusFont(15, FontWeight.Medium))
      Text(body, color = theme.textSecondary, style = argusFont(13))
    }
  }
}
