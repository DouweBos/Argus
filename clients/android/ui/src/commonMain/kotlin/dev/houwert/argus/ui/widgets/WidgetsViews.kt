package dev.houwert.argus.ui.widgets

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.widgets.WidgetLayout
import dev.houwert.argus.kit.protocol.generated.CustomWidget
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.kit.protocol.generated.WidgetTemplate
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.MenuAction
import dev.houwert.argus.ui.components.OverflowMenu
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** What a row's menu can do; null actions are left out (no control, or nothing to fix). */
class WidgetRowActions(
  val onEdit: (() -> Unit)? = null,
  val onFix: (() -> Unit)? = null,
  val onRefresh: (() -> Unit)? = null,
  val onDelete: (() -> Unit)? = null,
)

/**
 * One custom widget on the Widgets screen: a small live preview, its title, its data source and when it last
 * refreshed (or why it couldn't), and a trailing menu. [highlighted] marks the one a link opened.
 */
@Composable
fun CustomWidgetRow(
  widget: CustomWidget,
  now: Long,
  actions: WidgetRowActions,
  modifier: Modifier = Modifier,
  highlighted: Boolean = false,
  busy: Boolean = false,
) {
  val theme = ArgusTheme.colors
  val caption = if (busy && widget.status != WidgetStatus.failed) WidgetLayout.Caption("Refreshing", false) else WidgetLayout.caption(widget, now)
  var confirmDelete by remember { mutableStateOf(false) }
  Row(
    modifier.fillMaxWidth().background(if (highlighted) theme.accentSoft else theme.bgSecondary)
      .heightIn(min = ArgusMetrics.minTouchTarget).padding(start = 12.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    WidgetThumbnail(widget)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(widget.title, color = theme.text, style = ArgusTheme.typography.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(widget.sourceLabel, color = theme.textSecondary, style = ArgusTheme.typography.footnote, maxLines = 1)
      Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (caption.warning) Icon(Icon.warning, null, Modifier.size(12.dp), tint = theme.warning)
        Text(
          caption.text, color = if (caption.warning) theme.warning else theme.textMuted, style = ArgusTheme.typography.caption,
          maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
      }
    }
    val menu = listOfNotNull(
      actions.onEdit?.let { MenuAction("Edit", Icon.pencil, onClick = it) },
      actions.onFix?.takeIf { widget.status == WidgetStatus.failed }?.let { MenuAction("Ask to fix", Icon.assistant, onClick = it) },
      actions.onRefresh?.let { MenuAction("Refresh now", Icon.refresh, onClick = it) },
      actions.onDelete?.let { MenuAction("Delete", Icon.trash, destructive = true) { confirmDelete = true } },
    )
    if (menu.isNotEmpty()) OverflowMenu("More for ${widget.title}", menu)
  }
  if (confirmDelete) {
    ConfirmDialog(
      "Delete \"${widget.title}\"?", "Delete", onConfirm = { actions.onDelete?.invoke() }, onDismiss = { confirmDelete = false },
      message = "It disappears from your Home Screen too.", destructive = true,
    )
  }
}

/** The widget at its smallest size, shrunk to fit a row's leading slot. */
@Composable
fun WidgetThumbnail(widget: CustomWidget, modifier: Modifier = Modifier) {
  val size = WidgetLayout.fit(WidgetSize.small, widget.sizes)
  val full = WidgetFrame.size(size)
  val scale = minOf(76f / full.width.value, 56f / full.height.value)
  Box(modifier.width(76.dp).height(56.dp), contentAlignment = Alignment.Center) {
    ScaledWidget(size, scale) { CustomWidgetView(widget.view, widget.accent, size, status = widget.status, title = widget.title) }
  }
}

/** A template to start from: its preview on fixture data, title and one line. */
@Composable
fun WidgetTemplateCard(template: WidgetTemplate, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  val interaction = rememberInteraction()
  Column(
    modifier.clip(shape).background(theme.bgSecondary).border(1.dp, theme.borderSubtle, shape)
      .then(if (onClick != null) Modifier.argusClickable(interaction, shape = shape, label = template.title, onClick = onClick) else Modifier)
      .padding(10.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    BoxWithConstraints(Modifier.fillMaxWidth().height(PREVIEW_HEIGHT.dp), contentAlignment = Alignment.Center) {
      val size = WidgetLayout.fit(WidgetSize.small, template.sizes)
      val full = WidgetFrame.size(size)
      val scale = minOf(maxWidth.value / full.width.value, PREVIEW_HEIGHT / full.height.value)
      ScaledWidget(size, scale) { CustomWidgetView(template.view, template.accent, size) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(template.title, color = theme.text, style = argusFont(15, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(template.description, color = theme.textSecondary, style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
  }
}

private const val PREVIEW_HEIGHT = 130f

/** Templates two to a row on a phone, more on a wider screen. */
@Composable
fun WidgetTemplateGrid(templates: List<WidgetTemplate>, modifier: Modifier = Modifier, onPick: ((WidgetTemplate) -> Unit)? = null) {
  BoxWithConstraints(modifier.fillMaxWidth()) {
    val columns = (maxWidth.value / 180f).toInt().coerceIn(2, 4)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
      templates.chunked(columns).forEach { row ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          row.forEach { template -> WidgetTemplateCard(template, Modifier.weight(1f), onClick = onPick?.let { { it(template) } }) }
          repeat(columns - row.size) { Box(Modifier.weight(1f)) }
        }
      }
    }
  }
}
