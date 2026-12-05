package dev.houwert.argus.desktop.code

import androidx.compose.foundation.background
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.FuzzyFileMatcher
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * Quick open over the code panel: the session's files fuzzy-matched by name, [boost]ed ones (changed
 * files) first. Up and down move, Enter opens, Escape or a click outside closes.
 */
@Composable
internal fun QuickOpenOverlay(files: List<String>, boost: Set<String>, onOpen: (path: String, searched: Boolean) -> Unit, onDismiss: (searched: Boolean) -> Unit) {
  val theme = ArgusTheme.colors
  val matcher = remember(files) { FuzzyFileMatcher(files) }
  var query by remember { mutableStateOf("") }
  var selected by remember { mutableIntStateOf(0) }
  val matches = remember(matcher, query, boost) { matcher.search(query, boost, limit = 60) }
  val focus = remember { FocusRequester() }
  val list = rememberLazyListState()
  LaunchedEffect(Unit) { focus.requestFocus() }
  LaunchedEffect(selected) { if (matches.isNotEmpty()) list.animateScrollToItem(maxOf(0, selected - 4)) }
  Box(
    Modifier.fillMaxSize().background(theme.scrim)
      .argusClickable(rememberInteraction(), label = "Close quick open", ripple = false) { onDismiss(query.isNotEmpty()) },
    contentAlignment = Alignment.TopCenter,
  ) {
    Column(
      Modifier.padding(top = 60.dp).widthIn(max = 620.dp).fillMaxWidth(0.9f)
        .background(theme.surface, RoundedCornerShape(10.dp)).border(1.dp, theme.border, RoundedCornerShape(10.dp))
        // Swallows clicks so only the scrim closes it.
        .argusClickable(rememberInteraction(), label = null, ripple = false) {},
    ) {
      BasicTextField(
        query, { query = it; selected = 0 },
        Modifier.fillMaxWidth().padding(14.dp).focusRequester(focus).onPreviewKeyEvent { event ->
          if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
          when (event.key) {
            Key.DirectionDown -> { selected = (selected + 1).coerceAtMost(matches.lastIndex.coerceAtLeast(0)); true }
            Key.DirectionUp -> { selected = (selected - 1).coerceAtLeast(0); true }
            Key.Enter -> { matches.getOrNull(selected)?.let { onOpen(it.path, query.isNotEmpty()) }; true }
            Key.Escape -> { onDismiss(query.isNotEmpty()); true }
            else -> false
          }
        },
        textStyle = argusFont(15).copy(color = theme.text),
        cursorBrush = SolidColor(theme.accent),
        singleLine = true,
        decorationBox = { field ->
          Box {
            if (query.isEmpty()) Text("Go to file", color = theme.textMuted, style = argusFont(15))
            field()
          }
        },
      )
      Box(Modifier.fillMaxWidth().padding(horizontal = 0.dp).background(theme.border).size(1.dp))
      LazyColumn(Modifier.heightIn(max = 420.dp).padding(vertical = 4.dp), list) {
        itemsIndexed(matches, key = { _, m -> m.path }) { index, match ->
          MatchRow(match, index == selected) { onOpen(match.path, query.isNotEmpty()) }
        }
      }
      if (matches.isEmpty()) Text("No matching files", Modifier.padding(14.dp), color = theme.textMuted, style = argusFont(13))
    }
  }
}

@Composable
private fun MatchRow(match: FuzzyFileMatcher.Match, selected: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val name = match.path.substringAfterLast('/')
  val offset = match.path.length - name.length
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 6.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = match.path, ripple = false, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(6.dp))
      .padding(horizontal = 8.dp, vertical = 5.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    FileTypeIcon(match.path, Modifier.size(16.dp))
    Text(highlighted(name, match.indices.filter { it >= offset }.map { it - offset }, theme.accent), color = theme.text, style = argusFont(13), maxLines = 1)
    Text(match.path.substringBeforeLast('/', ""), Modifier.weight(1f), color = theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (match.isBoosted) Text("changed", color = theme.warning, style = argusFont(11))
  }
}

private fun highlighted(text: String, indices: List<Int>, color: Color): AnnotatedString = buildAnnotatedString {
  append(text)
  for (i in indices) if (i in text.indices) addStyle(SpanStyle(color = color, fontWeight = FontWeight.SemiBold), i, i + 1)
}
