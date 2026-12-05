package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.StreamingDraft
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The reply the agent is writing, laid out like the message it turns into (timestamp line included)
 * so the swap moves nothing. Markdown re-parses per batch; only a half-written diagram stays code.
 */
@Composable
fun StreamingReply(text: String, modifier: Modifier = Modifier) {
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    CompositionLocalProvider(LocalCodeCopySurface provides CodeCopySurface.Chat) {
      MarkdownView(text, baseSize = 15, streaming = true)
    }
    // Holds the timestamp's line, which the finished message fills.
    Text(" ", Modifier.alpha(0f).clearAndSetSemantics {}, style = argusFont(11))
  }
}

/** The transcript's draft row: reads the draft itself, so a batch redraws this row and nothing else. */
@Composable
internal fun StreamingReplyRow(host: HostStore, agentKey: String, modifier: Modifier) {
  val drafts by host.draftsByAgent.collectAsState()
  val text = drafts[agentKey]?.takeIf { it.kind == StreamingDraft.Kind.Text }?.text
  if (text.isNullOrBlank()) Spacer(modifier.height(0.dp)) else StreamingReply(text, modifier)
}

/** A text draft with something to show that the transcript doesn't already end with. */
internal fun StreamingDraft?.showsReply(lastReply: String?): Boolean =
  this != null && kind == StreamingDraft.Kind.Text && text.isNotBlank() && text.trim() != lastReply

/** The newest few lines of what the agent is thinking, muted, the older lines clipped off the top. */
@Composable
fun ThinkingTail(text: String, modifier: Modifier = Modifier, lines: Int = 3) {
  val tail = remember(text) { thinkingTail(text) }
  val maxHeight = with(LocalDensity.current) { (THINKING_SIZE * 1.25f * lines).sp.toDp() }
  Box(modifier.heightIn(max = maxHeight).clipToBounds(), contentAlignment = Alignment.BottomStart) {
    Text(
      tail,
      Modifier.wrapContentHeight(Alignment.Bottom, unbounded = true),
      color = ArgusTheme.colors.textMuted,
      style = argusFont(THINKING_SIZE),
    )
  }
}

private const val THINKING_SIZE = 12

/** Enough of the end to fill the lines, as running prose: line breaks would waste them. */
internal fun thinkingTail(text: String, limit: Int = 480): String {
  val flat = text.trim().replace(Regex("\\s+"), " ")
  if (flat.length <= limit) return flat
  val cut = flat.substring(flat.length - limit)
  return cut.substringAfter(' ', cut)
}
