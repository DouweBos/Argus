package dev.houwert.argus.desktop.palette

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Ctrl/Cmd+K over the window: type to find a command, a screen, a project or a session; Enter runs it. */
@Composable
fun CommandPalette(model: DesktopModel, onRun: (PaletteItem) -> Unit, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  var query by remember { mutableStateOf("") }
  var index by remember { mutableIntStateOf(0) }
  val all = remember { PaletteCommands.items(model, scope) }
  val matches = remember(query) { PaletteSearch.filter(all, query) }
  val focus = remember { FocusRequester() }
  val list = rememberLazyListState()
  LaunchedEffect(Unit) { focus.requestFocus() }
  LaunchedEffect(index, matches.size) { if (matches.isNotEmpty()) list.animateScrollToItem(index.coerceIn(0, matches.size - 1)) }
  fun run(item: PaletteItem) {
    onDismiss()
    onRun(item)
    DesktopTelemetry.capture(DesktopTelemetryEvent.PaletteUsed(item.kind.name.lowercase(), query.isNotBlank()))
    item.run()
  }
  // The scrim: a click outside closes it.
  Box(
    Modifier.fillMaxSize().background(theme.scrim).pointerInput(Unit) { detectTapGestures { onDismiss() } },
    contentAlignment = Alignment.TopCenter,
  ) {
    val shape = RoundedCornerShape(12.dp)
    Column(
      Modifier.padding(top = 72.dp).widthIn(max = 620.dp).fillMaxWidth().clip(shape).background(theme.bg).border(1.dp, theme.border, shape)
        .pointerInput(Unit) { detectTapGestures { } },
    ) {
      Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Icon(ArgusIcon.search, null, Modifier.size(16.dp), tint = theme.textMuted)
        Box(Modifier.weight(1f)) {
          if (query.isEmpty()) Text("Search commands, screens, projects and sessions", color = theme.textMuted, style = argusFont(15))
          BasicTextField(
            query, { query = it; index = 0 },
            Modifier.fillMaxWidth().focusRequester(focus).onPreviewKeyEvent { event ->
              if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
              when (event.key) {
                Key.DirectionDown -> { index = (index + 1).coerceAtMost(matches.size - 1); true }
                Key.DirectionUp -> { index = (index - 1).coerceAtLeast(0); true }
                Key.Enter, Key.NumPadEnter -> { matches.getOrNull(index)?.let(::run); true }
                Key.Escape -> { onDismiss(); true }
                else -> false
              }
            },
            singleLine = true, textStyle = argusFont(15).copy(color = theme.text), cursorBrush = SolidColor(theme.accent),
          )
        }
      }
      HorizontalDivider(color = theme.borderSubtle)
      if (matches.isEmpty()) {
        Text("Nothing matches", Modifier.padding(16.dp), color = theme.textMuted, style = argusFont(13))
      } else {
        LazyColumn(Modifier.heightIn(max = 420.dp).padding(6.dp), state = list) {
          itemsIndexed(matches, key = { _, item -> item.id }) { i, item -> PaletteRow(item, i == index) { run(item) } }
        }
      }
    }
  }
}

@Composable
private fun PaletteRow(item: PaletteItem, selected: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(6.dp)
  Row(
    Modifier.fillMaxWidth().argusClickable(interaction, shape = shape, label = item.title, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
      .padding(horizontal = 10.dp, vertical = 7.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    Icon(item.icon, null, Modifier.size(16.dp), tint = if (selected) theme.text else theme.textSecondary)
    Text(item.title, color = theme.text, style = argusFont(14), maxLines = 1, overflow = TextOverflow.Ellipsis)
    item.subtitle?.let { Text(it, Modifier.weight(1f), color = theme.textMuted, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis) }
      ?: Box(Modifier.weight(1f))
    (item.hint ?: item.kind.label.takeIf { item.kind != PaletteItem.Kind.Command })?.let { Text(it, color = theme.textMuted, style = argusFont(12)) }
  }
}
