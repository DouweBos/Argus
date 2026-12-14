package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.transcript.TranscriptTime
import dev.houwert.argus.ui.platform.rememberUses24HourClock
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/** Where a message's time goes: under each bubble (phones), or a header line per run (desktop, as on the Mac). */
enum class TranscriptTimeStyle { Bubble, Header }

/** Set by the desktop shell; phones keep the time under each bubble. */
val LocalTranscriptTimeStyle = staticCompositionLocalOf { TranscriptTimeStyle.Bubble }

/** The leading gutter a continuation's time shows in on hover (desktop). */
internal val TimeGutter: Dp = 56.dp

/** What every time label in a transcript reads: today (moving at midnight), the zone, locale and clock. */
@Immutable
data class TranscriptClockContext(
  val today: LocalDate,
  val zone: ZoneId,
  val locale: Locale = Locale.getDefault(),
  val hour24: Boolean? = null,
  val style: TranscriptTimeStyle = TranscriptTimeStyle.Bubble,
  /** Who a header line names for the agent's messages. */
  val agentName: String = "Agent",
  /** Header lines name their sender only once someone besides you and the agent has written. */
  val namesSenders: Boolean = false,
) {
  fun dayLabel(day: LocalDate): String = TranscriptTime.label(day, today, locale)
  fun time(timestamp: Double): String = TranscriptTime.time(timestamp, zone, locale, hour24)
  fun fullDateTime(timestamp: Double): String = TranscriptTime.fullDateTime(timestamp, zone, locale, hour24)
}

val LocalTranscriptClock = compositionLocalOf { TranscriptClockContext(LocalDate.now(), ZoneId.systemDefault()) }

@Composable
internal fun rememberTranscriptClock(agentName: String): TranscriptClockContext {
  val (today, zone) = rememberToday()
  val hour24 = rememberUses24HourClock()
  val style = LocalTranscriptTimeStyle.current
  return remember(today, zone, hour24, style, agentName) {
    TranscriptClockContext(today, zone, Locale.getDefault(), hour24, style, agentName)
  }
}

/** The rule and label before the first message of a day: the same look as a duty run's divider. */
@Composable
fun DayDivider(day: LocalDate, modifier: Modifier = Modifier) {
  MutedDivider(null, LocalTranscriptClock.current.dayLabel(day), modifier)
}

/** The day pinned to the top of the transcript while scrolling through it. */
@Composable
internal fun StickyDayLabel(day: LocalDate, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(50)
  Text(
    LocalTranscriptClock.current.dayLabel(day),
    modifier.background(theme.bg, shape).border(1.dp, theme.border, shape).padding(horizontal = 10.dp, vertical = 3.dp),
    color = theme.textMuted, style = argusFont(12, FontWeight.Medium), maxLines = 1,
  )
}

/** A message's time; hovering it gives the full date and time. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MessageTime(timestamp: Double, modifier: Modifier = Modifier) {
  val clock = LocalTranscriptClock.current
  val theme = ArgusTheme.colors
  TooltipBox(
    TooltipDefaults.rememberPlainTooltipPositionProvider(),
    { PlainTooltip { Text(clock.fullDateTime(timestamp)) } },
    rememberTooltipState(),
  ) {
    Text(clock.time(timestamp), modifier, color = theme.textMuted, style = argusFont(11), maxLines = 1)
  }
}

/** Desktop: the sender (with a third party in the chat) then the time above a run's first message, on the message's side. */
@Composable
internal fun MessageHeaderLine(sender: String?, timestamp: Double?, sending: Boolean, isUser: Boolean) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.spacedBy(6.dp, if (isUser) Alignment.End else Alignment.Start),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (sender != null) {
      Text(
        sender, Modifier.weight(1f, fill = false), color = theme.textSecondary,
        style = argusFont(12, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis,
      )
    }
    when {
      sending -> SendingLabel()
      timestamp != null -> MessageTime(timestamp)
    }
  }
}

/**
 * Desktop frame around a message: the run's header line above it, or (continuing a run) its time
 * in the leading gutter while hovered, as Slack does.
 */
@Composable
internal fun TimedMessageFrame(
  /** Null in a chat between you and the agent alone. */
  sender: String?,
  timestamp: Double?,
  header: Boolean,
  sending: Boolean,
  isUser: Boolean,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val hover = remember { MutableInteractionSource() }
  val hovered by hover.collectIsHoveredAsState()
  Row(modifier.hoverable(hover)) {
    Box(Modifier.width(TimeGutter).padding(end = 8.dp, top = if (isUser) 11.dp else 2.dp), contentAlignment = Alignment.TopEnd) {
      // Always laid out so hovering never shifts the row; shown only while hovered.
      if (!header && timestamp != null && !sending) MessageTime(timestamp, Modifier.alpha(if (hovered) 1f else 0f))
    }
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
      if (header && (timestamp != null || sending)) MessageHeaderLine(sender, timestamp, sending, isUser)
      content()
    }
  }
}
