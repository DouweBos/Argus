package dev.houwert.argus.ui.projects

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.ProjectColor
import dev.houwert.argus.kit.protocol.generated.ProjectFolderIcon
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.ProjectAccent
import dev.houwert.argus.ui.theme.argusFont

private val SWATCH = 30.dp

/** A folder icon's tint: its picked colour in this scheme, else the neutral look. */
@Composable
fun folderTint(color: ProjectColor?): Color =
  color?.let { ProjectAccent.color(it, ArgusTheme.colors.isDark) } ?: ArgusTheme.colors.textSecondary

/**
 * The project palette as swatches, led by the no-pick choice: "Default" for a folder (neutral),
 * "Automatic" for a project (the colour its path picks, shown as [automatic]). Folders and
 * projects share it so both pick colours the same way.
 */
@Composable
fun ProjectColorPicker(
  selection: ProjectColor?,
  onSelect: (ProjectColor?) -> Unit,
  noneLabel: String,
  automatic: ProjectColor? = null,
  enabled: Boolean = true,
) {
  val theme = ArgusTheme.colors
  FlowRow(spacing = 8.dp, rowSpacing = 8.dp, packed = true) {
    NoneChip(noneLabel, selection == null, automatic?.let { ProjectAccent.color(it, theme.isDark) }, enabled) { onSelect(null) }
    for (key in ProjectAccent.keys) {
      val picked = key == selection
      val interaction = rememberInteraction()
      Box(
        Modifier.size(SWATCH)
          .border(2.dp, if (picked) theme.text else Color.Transparent, CircleShape)
          .padding(3.dp)
          .background(ProjectAccent.color(key, theme.isDark), CircleShape)
          .argusClickable(interaction, enabled, CircleShape, label = ProjectAccent.label(key)) { onSelect(key) }
          .semantics { selected = picked },
        contentAlignment = Alignment.Center,
      ) {
        if (picked) Icon(ArgusIcon.check, null, Modifier.size(14.dp), tint = Color.White)
      }
    }
  }
}

@Composable
private fun NoneChip(label: String, picked: Boolean, dot: Color?, enabled: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(SWATCH / 2)
  val interaction = rememberInteraction()
  Row(
    Modifier.height(SWATCH)
      .border(if (picked) 2.dp else 1.dp, if (picked) theme.text else theme.border, shape)
      .argusClickable(interaction, enabled, shape, label = label, onClick = onClick)
      .semantics { selected = picked }
      .padding(horizontal = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (dot != null) Box(Modifier.size(10.dp).background(dot, CircleShape))
    Text(label, color = theme.text, style = argusFont(13, FontWeight.Medium), maxLines = 1)
  }
}

/** The plain folder, then each icon a folder can wear, drawn in its colour. Null is the plain folder. */
@Composable
fun FolderIconPicker(color: ProjectColor?, selection: ProjectFolderIcon?, onSelect: (ProjectFolderIcon?) -> Unit, enabled: Boolean = true) {
  val tint = folderTint(color)
  FlowRow(spacing = 8.dp, rowSpacing = 8.dp, packed = true) {
    IconCell(selection == null, tint, "Default", enabled, { onSelect(null) }) { Icon(ArgusIcon.folder, null, Modifier.size(18.dp), tint = tint) }
    for (icon in ProjectFolderIcon.entries) {
      IconCell(icon == selection, tint, icon.rawValue, enabled, { onSelect(icon) }) { Icon(ArgusIcon.folder(icon), null, Modifier.size(18.dp), tint = tint) }
    }
  }
}

@Composable
private fun IconCell(picked: Boolean, tint: Color, label: String, enabled: Boolean, onClick: () -> Unit, content: @Composable () -> Unit) {
  val shape = RoundedCornerShape(8.dp)
  val interaction = rememberInteraction()
  Box(
    Modifier.size(38.dp)
      .border(if (picked) 2.dp else 0.dp, if (picked) tint else Color.Transparent, shape)
      .background(tint.copy(alpha = if (picked) 0.2f else 0.08f), shape)
      .argusClickable(interaction, enabled, shape, label = label, onClick = onClick)
      .semantics { selected = picked },
    contentAlignment = Alignment.Center,
  ) { content() }
}

/** A folder's look: its colour, then its icon. Each pick applies at once. */
@Composable
fun FolderLookPanel(
  name: String,
  color: ProjectColor?,
  icon: ProjectFolderIcon?,
  onChange: (ProjectColor?, ProjectFolderIcon?) -> Unit,
  modifier: Modifier = Modifier,
  enabled: Boolean = true,
) {
  LookPanel(name, ArgusIcon.folder(icon), folderTint(color), modifier) {
    Section("Color") { ProjectColorPicker(color, { onChange(it, icon) }, "Default", enabled = enabled) }
    Section("Icon") { FolderIconPicker(color, icon, { onChange(color, it) }, enabled) }
  }
}

/** A project's badge colour; Automatic goes back to the one its path picks. */
@Composable
fun ProjectColorPanel(
  name: String,
  repoRoot: String,
  selection: ProjectColor?,
  onSelect: (ProjectColor?) -> Unit,
  modifier: Modifier = Modifier,
  enabled: Boolean = true,
) {
  val theme = ArgusTheme.colors
  val shown = selection ?: ProjectAccent.automatic(repoRoot)
  LookPanel(name, null, ProjectAccent.color(shown, theme.isDark), modifier) {
    Section("Color") { ProjectColorPicker(selection, onSelect, "Automatic", automatic = ProjectAccent.automatic(repoRoot), enabled = enabled) }
  }
}

@Composable
private fun LookPanel(
  name: String,
  icon: androidx.compose.ui.graphics.vector.ImageVector?,
  tint: Color,
  modifier: Modifier,
  content: @Composable () -> Unit,
) {
  val theme = ArgusTheme.colors
  Column(modifier.widthIn(max = 420.dp).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      if (icon != null) {
        Icon(icon, null, Modifier.size(18.dp), tint = tint)
      } else {
        Box(Modifier.size(12.dp).background(tint, CircleShape))
      }
      Text(name, color = theme.text, style = ArgusTheme.typography.headline, maxLines = 1)
    }
    content()
  }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Text(title, color = theme.textMuted, style = ArgusTheme.typography.caption)
    content()
  }
}
