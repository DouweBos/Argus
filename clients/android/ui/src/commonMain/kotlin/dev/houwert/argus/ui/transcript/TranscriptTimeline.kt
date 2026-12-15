package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.transcript.SimpleTranscript
import dev.houwert.argus.core.transcript.TranscriptItem
import dev.houwert.argus.core.transcript.TranscriptTime
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop

/** Each row's place in the timeline: its marks by id, and the day each row falls in (for the sticky label). */
@Immutable
internal class TranscriptDays(
  val marks: Map<String, TranscriptTime.Mark>,
  val dayOf: Map<String, LocalDate>,
) {
  fun divider(id: String): LocalDate? = marks[id]?.day
  fun header(id: String): Boolean = marks[id]?.header == true
}

/** Groups [rows] (row id to its timeline item, oldest first); rows with no dated item before them have no day. */
internal fun transcriptDays(rows: List<Pair<String, TranscriptTime.Item>>, zone: ZoneId): TranscriptDays {
  val marks = TranscriptTime.marks(rows.map { it.second }, zone)
  val dayOf = HashMap<String, LocalDate>(rows.size)
  var current: LocalDate? = null
  for ((id, item) in rows) {
    val itemId = (item as? TranscriptTime.Item.Message)?.id ?: (item as? TranscriptTime.Item.Marker)?.id
    current = itemId?.let { marks[it]?.day } ?: current
    current?.let { dayOf[id] = it }
  }
  return TranscriptDays(marks, dayOf)
}

internal fun TranscriptItem.timelineEntry(env: TranscriptEnvironment): Pair<String, TranscriptTime.Item> = id to when (this) {
  is TranscriptItem.Message -> TranscriptTime.item(message, message.id in env.threadAnchors, message.id in env.slackPosts)
  else -> TranscriptTime.Item.Activity
}

internal fun SimpleTranscript.Item.timelineEntry(env: TranscriptEnvironment): Pair<String, TranscriptTime.Item> = id to when (this) {
  is SimpleTranscript.Item.Message -> TranscriptTime.item(message, message.id in env.threadAnchors, message.id in env.slackPosts)
  else -> TranscriptTime.Item.Activity
}

/** Where each day's divider sits on screen, so the sticky label knows when to hide and when to be pushed. */
@Stable
internal class DayDividerTops {
  val tops = mutableStateMapOf<LocalDate, Float>()
  var containerTop by mutableFloatStateOf(0f)
  var labelHeight by mutableIntStateOf(0)
}

/** Keeps the sticky day on screen regardless of scrolling, for gallery stories. */
internal val LocalStickyDayAlwaysShown = compositionLocalOf { false }

/**
 * Counts the user's scrolling (drags, flings, mouse wheel) through nested scroll, which the list's own
 * programmatic scrolls (following a reply, jumping to the bottom) never dispatch.
 */
@Stable
internal class UserScrollTracker : NestedScrollConnection {
  var ticks by mutableIntStateOf(0)
    private set

  override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
    if (available.y != 0f) ticks++
    return Offset.Zero
  }

  override suspend fun onPreFling(available: Velocity): Velocity {
    ticks++
    return Velocity.Zero
  }
}

/** The row's own content, with its day's divider above it when it is the day's first message. */
@Composable
internal fun DatedRow(day: LocalDate?, tops: DayDividerTops, column: Modifier, content: @Composable () -> Unit) {
  if (day == null) {
    content()
    return
  }
  DisposableEffect(day) { onDispose { tops.tops.remove(day) } }
  Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
    DayDivider(day, column.onGloballyPositioned { tops.tops[day] = it.positionInRoot().y })
    content()
  }
}

/**
 * The day of the topmost row, pinned over the transcript while its own divider is above the top,
 * and pushed up by the next day's divider, as Slack's is. Built bottom-up, so the topmost row has the highest index.
 */
@Composable
internal fun BoxScope.StickyDay(list: LazyListState, days: TranscriptDays, tops: DayDividerTops, scrolling: UserScrollTracker) {
  val always = LocalStickyDayAlwaysShown.current
  var active by remember { mutableStateOf(false) }
  LaunchedEffect(scrolling) {
    // drop(1): the first value is the count so far, not a scroll.
    snapshotFlow { scrolling.ticks }.drop(1).collectLatest {
      active = true
      delay(STICKY_DAY_LINGER_MS)
      active = false
    }
  }
  val alpha by animateFloatAsState(if (always || active) 1f else 0f, tween(200), label = "stickyDay")
  val pin = with(LocalDensity.current) { 6.dp.toPx() }
  val gap = with(LocalDensity.current) { 4.dp.toPx() }
  val current by remember(days) {
    derivedStateOf {
      list.layoutInfo.visibleItemsInfo
        .filter { (it.key as? String)?.let(days.dayOf::containsKey) == true }
        .maxByOrNull { it.index }
        ?.let { days.dayOf[it.key as String] }
    }
  }
  val day = current ?: return
  val shown by remember(day) {
    derivedStateOf { tops.tops[day]?.let { it - tops.containerTop < pin } ?: true }
  }
  if (!shown || alpha == 0f) return
  val push by remember(day) {
    derivedStateOf {
      val next = tops.tops.filterKeys { it > day }.values.map { it - tops.containerTop }.filter { it >= 0 }.minOrNull()
      if (next == null) 0f else (next - (pin + tops.labelHeight + gap)).coerceAtMost(0f)
    }
  }
  StickyDayLabel(
    day,
    Modifier.align(Alignment.TopCenter).padding(top = 6.dp)
      .onSizeChanged { tops.labelHeight = it.height }
      .offset { IntOffset(0, push.toInt()) }
      .alpha(alpha),
  )
}

private const val STICKY_DAY_LINGER_MS = 2000L
