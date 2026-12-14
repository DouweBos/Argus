package dev.houwert.argus.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.CiLogLine
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * A job's log, monospace, opened at its end and following it while it grows, until scrolled
 * up. [truncated] says the computer only sent the tail.
 */
@Composable
fun CiLogView(lines: List<CiLogLine>, truncated: Boolean, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val state = rememberLazyListState()
  var follows by remember { mutableStateOf(true) }
  LaunchedEffect(state) {
    snapshotFlow { state.isScrollInProgress to state.canScrollForward }.collect { (scrolling, more) -> if (scrolling) follows = !more }
  }
  val header = if (truncated) 1 else 0
  LaunchedEffect(lines.size) {
    if (follows && lines.isNotEmpty()) state.scrollToItem(lines.lastIndex + header)
  }
  SelectionContainer(modifier) {
    LazyColumn(Modifier.fillMaxWidth().background(theme.bgSecondary), state = state, contentPadding = PaddingValues(12.dp)) {
      if (truncated) {
        item(key = "truncated") {
          Banner("Only the end of this log is shown; open the run on GitHub for all of it.", Modifier.padding(bottom = 8.dp), tone = Tone.Muted)
        }
      }
      itemsIndexed(lines) { _, line ->
        val color = when (line.kind) {
          CiLogLine.Kind.Error -> theme.error
          CiLogLine.Kind.Warning -> theme.warning
          CiLogLine.Kind.Command -> theme.accent
          CiLogLine.Kind.Group -> theme.text
          CiLogLine.Kind.Notice, CiLogLine.Kind.Plain -> theme.textSecondary
        }
        Text(
          line.text.ifEmpty { " " },
          color = color,
          style = argusFont(12, if (line.kind == CiLogLine.Kind.Group) FontWeight.SemiBold else FontWeight.Normal, mono = true),
          modifier = if (line.kind == CiLogLine.Kind.Group) Modifier.padding(top = 6.dp) else Modifier,
        )
      }
    }
  }
}
