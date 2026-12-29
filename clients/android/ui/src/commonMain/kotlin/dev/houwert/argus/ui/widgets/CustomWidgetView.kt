package dev.houwert.argus.ui.widgets

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.widgets.WidgetLayout
import dev.houwert.argus.kit.protocol.generated.WidgetAccent
import dev.houwert.argus.kit.protocol.generated.WidgetAxis
import dev.houwert.argus.kit.protocol.generated.WidgetNodeType
import dev.houwert.argus.kit.protocol.generated.WidgetProgressShape
import dev.houwert.argus.kit.protocol.generated.WidgetRow
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.kit.protocol.generated.WidgetTextStyle
import dev.houwert.argus.kit.protocol.generated.WidgetTone
import dev.houwert.argus.kit.protocol.generated.WidgetView
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.WidgetPalette
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.delay

/** The clock countdowns read; the gallery pins it, everything else ticks once a minute. */
val LocalWidgetNow = compositionLocalOf<Long?> { null }

/** A Home Screen widget's footprint at each size, as the phones lay them out. */
object WidgetFrame {
  fun size(size: WidgetSize): DpSize = when (size) {
    WidgetSize.small -> DpSize(158.dp, 158.dp)
    WidgetSize.medium -> DpSize(338.dp, 158.dp)
    else -> DpSize(338.dp, 354.dp)
  }

  val corner = 22.dp
}

private data class WidgetInk(val dark: Boolean, val accent: Color, val text: Color, val secondary: Color, val size: WidgetSize, val now: Long) {
  fun tone(tone: WidgetTone?): Color = WidgetPalette.tone(tone, dark)
}

/**
 * One custom widget as the Home Screen draws it, at [size]: its resolved [view] on the accent's tint, or a
 * placeholder while it has none. A failed refresh keeps the values with a warning dot; [stale] dims them.
 */
@Composable
fun CustomWidgetView(
  view: WidgetView?,
  accent: WidgetAccent,
  size: WidgetSize,
  modifier: Modifier = Modifier,
  status: WidgetStatus = WidgetStatus.ok,
  title: String? = null,
  stale: Boolean = false,
) {
  val dark = ArgusTheme.colors.isDark
  val now = rememberWidgetNow()
  val ink = WidgetInk(dark, WidgetPalette.accent(accent, dark), WidgetPalette.text(dark), WidgetPalette.secondaryText(dark), size, now)
  val shape = RoundedCornerShape(WidgetFrame.corner)
  Box(
    modifier.requiredSize(WidgetFrame.size(size)).clip(shape).background(WidgetPalette.background(accent, dark)).padding(14.dp),
  ) {
    Box(Modifier.fillMaxSize().alpha(if (stale) 0.5f else 1f)) {
      if (view == null) Placeholder(ink, title, status) else Node(view, ink, Modifier.fillMaxSize())
    }
    if (view != null && WidgetLayout.showsWarning(status)) {
      Box(Modifier.align(Alignment.TopEnd).size(8.dp).clip(CircleShape).background(ink.tone(WidgetTone.warn)))
    }
  }
}

/** Where a widget removed from its computer still sits on the Home Screen. */
@Composable
fun RemovedWidgetView(size: WidgetSize, modifier: Modifier = Modifier) {
  val dark = ArgusTheme.colors.isDark
  Box(
    modifier.requiredSize(WidgetFrame.size(size)).clip(RoundedCornerShape(WidgetFrame.corner))
      .background(WidgetPalette.background(WidgetAccent.graphite, dark)).padding(14.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text("Widget removed", color = WidgetPalette.secondaryText(dark), style = argusFont(13, FontWeight.Medium), textAlign = TextAlign.Center)
  }
}

/** [content] drawn at its full size and shrunk by [scale], taking only the shrunk room. */
@Composable
fun ScaledWidget(size: WidgetSize, scale: Float, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val full = WidgetFrame.size(size)
  Box(modifier.requiredSize(full.width * scale, full.height * scale), contentAlignment = Alignment.Center) {
    Box(Modifier.requiredSize(full).graphicsLayer(scaleX = scale, scaleY = scale)) { content() }
  }
}

/** The clock widgets read: the pinned one, else the time, ticking on each minute. */
@Composable
fun rememberWidgetNow(): Long {
  val pinned = LocalWidgetNow.current
  var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
  LaunchedEffect(pinned) {
    while (pinned == null) {
      delay(60_000 - now % 60_000)
      now = System.currentTimeMillis()
    }
  }
  return pinned ?: now
}

@Composable
private fun BoxScope.Placeholder(ink: WidgetInk, title: String?, status: WidgetStatus) {
  if (title != null) {
    Text(title, Modifier.align(Alignment.TopStart), color = ink.secondary, style = argusFont(12, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
  Text(
    WidgetLayout.placeholder(status), Modifier.align(Alignment.Center), color = ink.secondary,
    style = argusFont(13), textAlign = TextAlign.Center,
  )
}

@Composable
private fun Node(node: WidgetView, ink: WidgetInk, modifier: Modifier = Modifier) {
  when (node.type) {
    WidgetNodeType.stack -> Stack(node, ink, modifier)
    WidgetNodeType.text -> TextNode(node, ink, modifier)
    WidgetNodeType.metric -> Metric(node, ink, modifier)
    WidgetNodeType.list -> ListNode(node, ink, modifier)
    WidgetNodeType.progress -> Progress(node, ink, modifier)
    WidgetNodeType.sparkline -> Sparkline(node, ink, modifier)
    WidgetNodeType.badge -> Pill(node.text ?: node.value.orEmpty(), node.tone, ink, modifier)
    WidgetNodeType.countdown -> Countdown(node, ink, modifier)
    else -> Unit
  }
}

@Composable
private fun Stack(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val spacing = (node.spacing ?: WidgetLayout.DEFAULT_SPACING).dp
  val children = WidgetLayout.children(node, ink.size)
  if (node.axis == WidgetAxis.horizontal) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(spacing), verticalAlignment = Alignment.Top) {
      children.forEach { child -> if (child.type == WidgetNodeType.spacer) Spacer(Modifier.weight(1f)) else Node(child, ink) }
    }
  } else {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(spacing)) {
      children.forEach { child -> if (child.type == WidgetNodeType.spacer) Spacer(Modifier.weight(1f)) else Node(child, ink, Modifier.fillMaxWidth()) }
    }
  }
}

@Composable
private fun TextNode(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val (style, color) = when (node.style) {
    WidgetTextStyle.title -> argusFont(17, FontWeight.SemiBold) to ink.text
    WidgetTextStyle.caption -> argusFont(12, FontWeight.Medium) to ink.secondary
    WidgetTextStyle.mono -> argusFont(13, mono = true) to ink.text
    else -> argusFont(14) to ink.text
  }
  Text(
    node.text.orEmpty(), modifier, color = node.tone?.let(ink::tone) ?: color, style = style,
    maxLines = node.maxLines?.toInt() ?: if (node.style == WidgetTextStyle.title) 2 else 3, overflow = TextOverflow.Ellipsis,
  )
}

@Composable
private fun Metric(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  // With no delta to colour, a tone colours the value itself ("2 waiting" in orange).
  val valueColor = if (node.delta == null && node.tone != null) ink.tone(node.tone) else ink.accent
  Column(modifier, verticalArrangement = Arrangement.spacedBy(1.dp)) {
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
      Text(node.value.orEmpty(), color = valueColor, style = argusFont(if (ink.size == WidgetSize.small) 28 else 34, FontWeight.Bold), maxLines = 1)
      node.unit?.let { Text(it, Modifier.padding(bottom = 5.dp), color = ink.secondary, style = argusFont(15, FontWeight.Medium), maxLines = 1) }
      node.delta?.let { Text(it, Modifier.padding(bottom = 6.dp, start = 3.dp), color = ink.tone(node.tone), style = argusFont(13, FontWeight.SemiBold), maxLines = 1) }
    }
    node.label?.let { Text(it, color = ink.secondary, style = argusFont(12, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis) }
  }
}

@Composable
private fun ListNode(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val rows = WidgetLayout.rows(node, ink.size)
  Column(modifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
    node.label?.let { Text(it, color = ink.secondary, style = argusFont(11, FontWeight.SemiBold), maxLines = 1) }
    if (rows.isEmpty()) {
      Text(node.empty ?: "Nothing here", color = ink.secondary, style = argusFont(13), maxLines = 2)
    }
    rows.forEach { ListLine(it, ink) }
  }
}

@Composable
private fun ListLine(row: WidgetRow, ink: WidgetInk) {
  Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Column(Modifier.weight(1f)) {
      Text(row.title, color = ink.text, style = argusFont(13, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
      row.caption?.let { Text(it, color = ink.secondary, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis) }
    }
    row.badge?.let { Pill(it, row.tone, ink) }
  }
}

@Composable
private fun Pill(label: String, tone: WidgetTone?, ink: WidgetInk, modifier: Modifier = Modifier) {
  Box(modifier) {
    Text(
      label, Modifier.clip(CircleShape).background(WidgetPalette.toneFill(tone, ink.dark)).padding(horizontal = 7.dp, vertical = 2.dp),
      color = ink.tone(tone), style = argusFont(11, FontWeight.SemiBold), maxLines = 1,
    )
  }
}

@Composable
private fun Progress(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val fraction = WidgetLayout.fraction(node)
  val track = ink.secondary.copy(alpha = 0.22f)
  if (node.shape == WidgetProgressShape.ring) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
      Canvas(Modifier.size(44.dp)) {
        val stroke = Stroke(width = 6.dp.toPx(), cap = StrokeCap.Round)
        drawArc(track, 0f, 360f, useCenter = false, style = stroke)
        drawArc(ink.accent, -90f, 360f * fraction, useCenter = false, style = stroke)
      }
      node.label?.let { Text(it, color = ink.secondary, style = argusFont(12, FontWeight.Medium), maxLines = 2) }
    }
  } else {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
      Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(track)) {
        Box(Modifier.fillMaxWidth(fraction).height(6.dp).clip(CircleShape).background(ink.accent))
      }
      node.label?.let { Text(it, color = ink.secondary, style = argusFont(12, FontWeight.Medium), maxLines = 1) }
    }
  }
}

@Composable
private fun Sparkline(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val points = WidgetLayout.sparkline(node.points.orEmpty())
  val height: Dp = if (ink.size == WidgetSize.large) 56.dp else 30.dp
  Canvas(modifier.fillMaxWidth().height(height)) {
    if (points.size < 2) return@Canvas
    val inset = 2.dp.toPx()
    val step = size.width / (points.size - 1)
    val path = Path()
    points.forEachIndexed { i, p ->
      val at = Offset(i * step, inset + (size.height - 2 * inset) * (1 - p.toFloat()))
      if (i == 0) path.moveTo(at.x, at.y) else path.lineTo(at.x, at.y)
    }
    drawPath(path, ink.accent, style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
  }
}

@Composable
private fun Countdown(node: WidgetView, ink: WidgetInk, modifier: Modifier) {
  val date = node.date?.toLong()
  Column(modifier, verticalArrangement = Arrangement.spacedBy(1.dp)) {
    node.label?.let { Text(it, color = ink.secondary, style = argusFont(12, FontWeight.Medium), maxLines = 1) }
    val value = when {
      date == null -> "–"
      node.label != null -> WidgetLayout.countdownValue(date, ink.now)
      else -> WidgetLayout.countdown(date, ink.now)
    }
    Text(value, color = ink.accent, style = argusFont(26, FontWeight.Bold), maxLines = 1)
  }
}

/** Lets a caller fix the clock for everything below, as the gallery does. */
@Composable
fun ProvideWidgetNow(now: Long?, content: @Composable () -> Unit) {
  CompositionLocalProvider(LocalWidgetNow provides now, content = content)
}
