package dev.houwert.argus.app.widgets

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Paint
import android.net.Uri
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import dev.houwert.argus.app.MainActivity
import dev.houwert.argus.app.R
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
import dev.houwert.argus.ui.theme.WidgetPalette
import androidx.glance.color.ColorProvider as DayNight

/**
 * Argus Custom's drawing, on the same contract as the in-app renderer (`:ui`'s `CustomWidgetView`): the
 * rows, sizes, scaling and colours come from [WidgetLayout] and [WidgetPalette]; only the primitives differ.
 * Glance has no canvas, so a sparkline and a ring are bitmaps; a countdown under a day is an OS chronometer.
 */
internal class GlanceInk(val accent: WidgetAccent, val size: WidgetSize, val now: Long, stale: Boolean, val dark: Boolean) {
  private val fade = if (stale) 0.5f else 1f
  private fun both(pick: (Boolean) -> Color) = DayNight(day = pick(false).fade(), night = pick(true).fade())
  private fun Color.fade() = copy(alpha = alpha * fade)

  val background = DayNight(day = WidgetPalette.background(accent, false), night = WidgetPalette.background(accent, true))
  val accentColor = both { WidgetPalette.accent(accent, it) }
  val text = both { WidgetPalette.text(it) }
  val secondary = both { WidgetPalette.secondaryText(it) }
  fun tone(tone: WidgetTone?) = both { WidgetPalette.tone(tone, it) }
  fun toneFill(tone: WidgetTone?) = both { WidgetPalette.toneFill(tone, it) }
  /** Bitmaps can't follow the scheme, so they are drawn for the one showing now. */
  fun accentNow(): Int = WidgetPalette.accent(accent, dark).fade().toArgb()
  fun trackNow(): Int = WidgetPalette.secondaryText(dark).copy(alpha = 0.22f * fade).toArgb()
}

internal fun openUrl(context: Context, url: String): Action {
  val uri = Uri.parse(url)
  val intent = if (uri.scheme.equals("argus", ignoreCase = true)) Intent(Intent.ACTION_VIEW, uri, context, MainActivity::class.java)
  else Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  return actionStartActivity(intent)
}

/** One placed widget's face: its values, or a placeholder until it has some; a failed refresh adds a warning dot. */
@Composable
internal fun GlanceWidgetFace(view: WidgetView?, status: WidgetStatus, title: String, ink: GlanceInk) {
  Box(GlanceModifier.fillMaxSize()) {
    if (view == null) {
      Column(GlanceModifier.fillMaxSize()) {
        Text(title, style = TextStyle(color = ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium), maxLines = 1)
        Box(GlanceModifier.fillMaxWidth().defaultWeight(), contentAlignment = Alignment.Center) {
          Text(WidgetLayout.placeholder(status), style = TextStyle(color = ink.secondary, fontSize = 13.sp))
        }
      }
    } else {
      GlanceNode(view, ink, GlanceModifier.fillMaxSize())
    }
    if (view != null && WidgetLayout.showsWarning(status)) {
      Box(GlanceModifier.fillMaxSize(), contentAlignment = Alignment.TopEnd) {
        Box(GlanceModifier.size(8.dp).cornerRadius(4.dp).background(ink.tone(WidgetTone.warn))) {}
      }
    }
  }
}

@Composable
private fun GlanceNode(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier = GlanceModifier) {
  when (node.type) {
    WidgetNodeType.stack -> GlanceStack(node, ink, modifier)
    WidgetNodeType.text -> GlanceText(node, ink, modifier)
    WidgetNodeType.metric -> GlanceMetric(node, ink, modifier)
    WidgetNodeType.list -> GlanceList(node, ink, modifier)
    WidgetNodeType.progress -> GlanceProgress(node, ink, modifier)
    WidgetNodeType.sparkline -> GlanceSparkline(node, ink, modifier)
    WidgetNodeType.badge -> GlancePill(node.text ?: node.value.orEmpty(), node.tone, ink, modifier)
    WidgetNodeType.countdown -> GlanceCountdown(node, ink, modifier)
    else -> Unit
  }
}

@Composable
private fun GlanceStack(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val spacing = (node.spacing ?: WidgetLayout.DEFAULT_SPACING).dp
  val children = WidgetLayout.children(node, ink.size)
  if (node.axis == WidgetAxis.horizontal) {
    Row(modifier) {
      children.forEachIndexed { i, child ->
        if (i > 0) Spacer(GlanceModifier.width(spacing))
        if (child.type == WidgetNodeType.spacer) Spacer(GlanceModifier.defaultWeight()) else GlanceNode(child, ink)
      }
    }
  } else {
    Column(modifier) {
      children.forEachIndexed { i, child ->
        if (i > 0) Spacer(GlanceModifier.height(spacing))
        if (child.type == WidgetNodeType.spacer) Spacer(GlanceModifier.defaultWeight()) else GlanceNode(child, ink, GlanceModifier.fillMaxWidth())
      }
    }
  }
}

@Composable
private fun GlanceText(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val color = node.tone?.let(ink::tone)
  val style = when (node.style) {
    WidgetTextStyle.title -> TextStyle(color = color ?: ink.text, fontSize = 17.sp, fontWeight = FontWeight.Bold)
    WidgetTextStyle.caption -> TextStyle(color = color ?: ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
    WidgetTextStyle.mono -> TextStyle(color = color ?: ink.text, fontSize = 13.sp, fontFamily = FontFamily.Monospace)
    else -> TextStyle(color = color ?: ink.text, fontSize = 14.sp)
  }
  Text(node.text.orEmpty(), modifier, style = style, maxLines = node.maxLines?.toInt() ?: if (node.style == WidgetTextStyle.title) 2 else 3)
}

@Composable
private fun GlanceMetric(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val valueColor = if (node.delta == null && node.tone != null) ink.tone(node.tone) else ink.accentColor
  Column(modifier) {
    Row(verticalAlignment = Alignment.Bottom) {
      Text(node.value.orEmpty(), style = TextStyle(color = valueColor, fontSize = if (ink.size == WidgetSize.small) 28.sp else 32.sp, fontWeight = FontWeight.Bold), maxLines = 1)
      node.unit?.let {
        Spacer(GlanceModifier.width(3.dp))
        Text(it, GlanceModifier.padding(bottom = 4.dp), style = TextStyle(color = ink.secondary, fontSize = 15.sp, fontWeight = FontWeight.Medium), maxLines = 1)
      }
      node.delta?.let {
        Spacer(GlanceModifier.width(6.dp))
        Text(it, GlanceModifier.padding(bottom = 5.dp), style = TextStyle(color = ink.tone(node.tone), fontSize = 13.sp, fontWeight = FontWeight.Bold), maxLines = 1)
      }
    }
    node.label?.let { Text(it, style = TextStyle(color = ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium), maxLines = 1) }
  }
}

@Composable
private fun GlanceList(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val rows = WidgetLayout.rows(node, ink.size)
  Column(modifier) {
    node.label?.let {
      Text(it, style = TextStyle(color = ink.secondary, fontSize = 11.sp, fontWeight = FontWeight.Bold), maxLines = 1)
      Spacer(GlanceModifier.height(5.dp))
    }
    if (rows.isEmpty()) Text(node.empty ?: "Nothing here", style = TextStyle(color = ink.secondary, fontSize = 13.sp), maxLines = 2)
    rows.forEachIndexed { i, row ->
      if (i > 0) Spacer(GlanceModifier.height(6.dp))
      GlanceRow(row, ink)
    }
  }
}

@Composable
private fun GlanceRow(row: WidgetRow, ink: GlanceInk) {
  val context = LocalContext.current
  // A small widget is one tap target; the bigger ones open each row's own link.
  val link = row.link?.takeIf { ink.size != WidgetSize.small }
  Row(
    GlanceModifier.fillMaxWidth().then(if (link != null) GlanceModifier.clickable(openUrl(context, link)) else GlanceModifier),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Column(GlanceModifier.defaultWeight()) {
      Text(row.title, style = TextStyle(color = ink.text, fontSize = 13.sp, fontWeight = FontWeight.Medium), maxLines = 1)
      row.caption?.let { Text(it, style = TextStyle(color = ink.secondary, fontSize = 11.sp), maxLines = 1) }
    }
    row.badge?.let {
      Spacer(GlanceModifier.width(8.dp))
      GlancePill(it, row.tone, ink)
    }
  }
}

@Composable
private fun GlancePill(label: String, tone: WidgetTone?, ink: GlanceInk, modifier: GlanceModifier = GlanceModifier) {
  Box(modifier) {
    Text(
      label, GlanceModifier.cornerRadius(10.dp).background(ink.toneFill(tone)).padding(horizontal = 7.dp, vertical = 2.dp),
      style = TextStyle(color = ink.tone(tone), fontSize = 11.sp, fontWeight = FontWeight.Bold), maxLines = 1,
    )
  }
}

@Composable
private fun GlanceProgress(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val fraction = WidgetLayout.fraction(node)
  if (node.shape == WidgetProgressShape.ring) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
      Image(ImageProvider(ringBitmap(fraction, ink)), contentDescription = null, modifier = GlanceModifier.size(44.dp))
      node.label?.let {
        Spacer(GlanceModifier.width(10.dp))
        Text(it, style = TextStyle(color = ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium), maxLines = 2)
      }
    }
  } else {
    Column(modifier) {
      LinearProgressIndicator(fraction, GlanceModifier.fillMaxWidth().height(6.dp), color = ink.accentColor, backgroundColor = ink.secondary)
      node.label?.let {
        Spacer(GlanceModifier.height(4.dp))
        Text(it, style = TextStyle(color = ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium), maxLines = 1)
      }
    }
  }
}

@Composable
private fun GlanceSparkline(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val points = WidgetLayout.sparkline(node.points.orEmpty())
  if (points.size < 2) return
  val height = if (ink.size == WidgetSize.large) 56 else 30
  Image(ImageProvider(sparklineBitmap(points, height, ink)), contentDescription = null, modifier = modifier.fillMaxWidth().height(height.dp))
}

@Composable
private fun GlanceCountdown(node: WidgetView, ink: GlanceInk, modifier: GlanceModifier) {
  val date = node.date?.toLong()
  Column(modifier) {
    node.label?.let { Text(it, style = TextStyle(color = ink.secondary, fontSize = 12.sp, fontWeight = FontWeight.Medium), maxLines = 1) }
    val left = date?.let { it - ink.now }
    if (left != null && left in 1 until DAY_MILLIS) {
      // Under a day the OS ticks it, so it stays right between refreshes.
      val views = RemoteViews(LocalContext.current.packageName, R.layout.widget_countdown).apply {
        setChronometer(R.id.countdown, SystemClock.elapsedRealtime() + left, null, true)
        setChronometerCountDown(R.id.countdown, true)
        setTextColor(R.id.countdown, ink.accentNow())
      }
      AndroidRemoteViews(views)
    } else {
      val value = when {
        date == null -> "–"
        node.label != null -> WidgetLayout.countdownValue(date, ink.now)
        else -> WidgetLayout.countdown(date, ink.now)
      }
      Text(value, style = TextStyle(color = ink.accentColor, fontSize = 26.sp, fontWeight = FontWeight.Bold), maxLines = 1)
    }
  }
}

private const val DAY_MILLIS = 24 * 60 * 60 * 1000L
private const val BITMAP_SCALE = 3

private fun sparklineBitmap(points: List<Double>, heightDp: Int, ink: GlanceInk): Bitmap {
  val width = 300 * BITMAP_SCALE / 2
  val height = heightDp * BITMAP_SCALE
  val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
  val canvas = android.graphics.Canvas(bitmap)
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = ink.accentNow()
    style = Paint.Style.STROKE
    strokeWidth = 2f * BITMAP_SCALE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  val inset = paint.strokeWidth
  val step = (width - 2 * inset) / (points.size - 1)
  val path = android.graphics.Path()
  points.forEachIndexed { i, p ->
    val x = inset + i * step
    val y = inset + (height - 2 * inset) * (1 - p.toFloat())
    if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
  }
  canvas.drawPath(path, paint)
  return bitmap
}

private fun ringBitmap(fraction: Float, ink: GlanceInk): Bitmap {
  val side = 44 * BITMAP_SCALE
  val bitmap = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
  val canvas = android.graphics.Canvas(bitmap)
  val stroke = 6f * BITMAP_SCALE
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = stroke
    strokeCap = Paint.Cap.ROUND
  }
  val oval = android.graphics.RectF(stroke / 2, stroke / 2, side - stroke / 2, side - stroke / 2)
  paint.color = ink.trackNow()
  canvas.drawArc(oval, 0f, 360f, false, paint)
  paint.color = ink.accentNow()
  canvas.drawArc(oval, -90f, 360f * fraction, false, paint)
  return bitmap
}
