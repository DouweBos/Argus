package dev.houwert.argus.ui.usage

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.text.font.FontWeight
import dev.houwert.argus.ui.theme.argusFont
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.produceState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.usage.UsageLevel
import dev.houwert.argus.core.usage.UsageModelKey
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.kit.protocol.generated.UsageRange
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.delay

/**
 * How Usage opens a model's detail, the price editor and the counted models: the phone pushes
 * onto its stack. Unset, rows don't open anything.
 */
class UsageNavigation(
  /** A model under Cost or Tokens, over the range on screen. */
  val openModel: (UsageModelKey, UsageTab, UsageRange) -> Unit,
  /** Opens the price editor, adding this model when one is given. */
  val openPrices: (String?) -> Unit,
  /** Opens which models Usage counts or leaves out. */
  val openCountedModels: () -> Unit,
)

val LocalUsageNavigation = staticCompositionLocalOf<UsageNavigation?> { null }

/** The wall clock, ticking every [everyMs] so countdowns move while the screen sits open. */
@Composable
fun rememberNow(everyMs: Long = 30_000): State<Long> =
  produceState(System.currentTimeMillis()) {
    while (true) {
      delay(everyMs)
      value = System.currentTimeMillis()
    }
  }

internal fun UsageLevel.tone(): Tone = when (this) {
  UsageLevel.Normal -> Tone.Accent
  UsageLevel.Warning -> Tone.Warning
  UsageLevel.Critical -> Tone.Danger
}

/**
 * A rounded bar filled with the used share; the track is the theme's hover tint. With [pace], a tick
 * marks where an even spend would have the fill by now, labelled "Pace" unless [labelsPace] is off.
 */
@Composable
fun UsageBar(fraction: Double, tone: Tone, modifier: Modifier = Modifier, pace: Double? = null, labelsPace: Boolean = true) {
  val theme = ArgusTheme.colors
  Column(modifier.fillMaxWidth().clearAndSetSemantics {}, verticalArrangement = Arrangement.spacedBy(5.dp)) {
    Box(Modifier.fillMaxWidth().height(6.dp)) {
      Box(Modifier.fillMaxSize().paceNotch(pace).clip(CircleShape).background(theme.bgHover)) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(fraction.toFloat().coerceIn(0f, 1f)).clip(CircleShape).background(tone.color(theme)))
      }
      if (pace != null) {
        AtFraction(pace, Modifier.matchParentSize().wrapContentHeight(unbounded = true)) {
          // As wide as the notch, so both stay inside the bar's ends at the same spot.
          Box(Modifier.padding(horizontal = 1.5.dp)) {
            Box(Modifier.size(2.dp, 12.dp).clip(RoundedCornerShape(1.dp)).background(theme.textSecondary))
          }
        }
      }
    }
    if (pace != null && labelsPace) {
      AtFraction(pace, Modifier.fillMaxWidth()) {
        Text("Pace", color = theme.textSecondary, style = argusFont(10, FontWeight.Medium))
      }
    }
  }
}

/** Cuts a 5dp gap out of the bar at [pace], so the tick reads on the fill and the track alike. */
private fun Modifier.paceNotch(pace: Double?): Modifier {
  pace ?: return this
  return graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen).drawWithContent {
    drawContent()
    val notch = 5.dp.toPx()
    val left = (size.width * pace.toFloat() - notch / 2).coerceIn(0f, maxOf(0f, size.width - notch))
    drawRect(Color.Transparent, Offset(left, 0f), Size(notch, size.height), blendMode = BlendMode.Clear)
  }
}

/** Centres [content] at [fraction] of the width, kept inside both ends. */
@Composable
private fun AtFraction(fraction: Double, modifier: Modifier, content: @Composable () -> Unit) {
  Layout(content, modifier) { measurables, constraints ->
    val placeable = measurables.single().measure(constraints.copy(minWidth = 0, minHeight = 0))
    val width = constraints.maxWidth
    val height = constraints.constrainHeight(placeable.height)
    layout(width, height) {
      val x = (width * fraction - placeable.width / 2.0).roundToInt().coerceIn(0, maxOf(0, width - placeable.width))
      placeable.place(x, (height - placeable.height) / 2)
    }
  }
}

/** "Resets in 2h" as the tail of a sentence: "resets in 2h". */
internal fun String.lowercaseFirst(): String = replaceFirstChar { it.lowercase() }

/** Runners' messages carry code spans ("Run `codex login`"); those read as monospace. */
internal fun inlineCode(source: String): AnnotatedString = buildAnnotatedString {
  source.split('`').forEachIndexed { index, part ->
    if (index % 2 == 1) withStyle(SpanStyle(fontFamily = FontFamily.Monospace)) { append(part) } else append(part)
  }
}

/** "just now", "4 min ago", "2 h ago", "3 d ago". */
internal fun agoLabel(thenMs: Double, nowMs: Long): String {
  val minutes = ((nowMs - thenMs) / 60_000).toLong()
  return when {
    minutes < 1 -> "just now"
    minutes < 60 -> "$minutes min ago"
    minutes < 1440 -> "${minutes / 60} h ago"
    else -> "${minutes / 1440} d ago"
  }
}
