package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.theme.ArgusColors
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Two panes side by side over a hairline, the left one [leftWidth] wide. */
@Composable
internal fun SplitPanes(leftWidth: Dp, left: @Composable () -> Unit, right: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
  // A narrow panel gives the list at most 40%, so the detail beside it stays readable.
  val listWidth = minOf(leftWidth, maxWidth * 0.4f)
  Row(Modifier.fillMaxWidth()) {
    Box(Modifier.width(listWidth).fillMaxHeight()) { left() }
    Box(Modifier.width(1.dp).fillMaxHeight().background(theme.border))
    Box(Modifier.weight(1f).fillMaxHeight()) { right() }
  }
  }
}

/** A file in a git list: type icon, name, its folder, a status letter and trailing controls. */
@Composable
internal fun GitFileRow(
  path: String,
  badge: String,
  selected: Boolean,
  onClick: () -> Unit,
  trailing: @Composable RowScope.() -> Unit = {},
) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val fill = when {
    selected -> theme.selection
    interaction.hovered -> theme.bgHover
    else -> Color.Transparent
  }
  Row(
    Modifier.fillMaxWidth()
      .padding(horizontal = 6.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = path, ripple = false, onClick = onClick)
      .background(fill, RoundedCornerShape(6.dp))
      .padding(horizontal = 8.dp, vertical = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    FileTypeIcon(path, Modifier.size(16.dp))
    Text(path.substringAfterLast('/'), color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
    val folder = path.substringBeforeLast('/', "")
    Text(folder, Modifier.weight(1f), color = theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
    trailing()
    Text(badge, Modifier.width(14.dp), color = badgeColor(badge, theme), style = argusFont(12, FontWeight.SemiBold, mono = true))
  }
}

internal fun badgeColor(badge: String, theme: ArgusColors): Color = when (badge) {
  "A", "?" -> theme.success
  "D" -> theme.error
  "U" -> theme.warning
  else -> theme.textSecondary
}

/** A compact icon button for dense rows, where the touch-size [dev.houwert.argus.ui.components.IconBtn] is too tall. */
@Composable
internal fun RowIconButton(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Box(
    Modifier.size(22.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(5.dp), label = label, ripple = false, onClick = onClick)
      .background(if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(5.dp)),
    contentAlignment = Alignment.Center,
  ) {
    androidx.compose.material3.Icon(icon, label, Modifier.size(14.dp), tint = theme.textSecondary)
  }
}

/** The last action's failure over the panel, with a way to dismiss it. */
@Composable
internal fun GitFailureBanner(workspace: GitWorkspace) {
  val theme = ArgusTheme.colors
  val failure by workspace.failure.collectAsState()
  val current = failure ?: return
  Row(
    Modifier.fillMaxWidth().background(theme.errorSoft).padding(horizontal = 12.dp, vertical = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Text(current.message, Modifier.weight(1f), color = theme.text, style = argusFont(12), maxLines = 3, overflow = TextOverflow.Ellipsis)
    Btn("Dismiss", tone = ButtonTone.Ghost, small = true, hugs = true, onClick = workspace::dismissFailure)
  }
}
