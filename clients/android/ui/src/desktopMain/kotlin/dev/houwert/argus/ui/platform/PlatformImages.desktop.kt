package dev.houwert.argus.ui.platform

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.graphics.toComposeImageBitmap
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jetbrains.skia.Data
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.Font
import org.jetbrains.skia.FontMgr
import org.jetbrains.skia.FontStyle
import org.jetbrains.skia.TextLine
import org.jetbrains.skia.Image
import org.jetbrains.skia.Rect
import org.jetbrains.skia.Surface
import org.jetbrains.skia.svg.SVGDOM

actual fun decodeImage(bytes: ByteArray): ImageBitmap? =
  runCatching { Image.makeFromEncoded(bytes).toComposeImageBitmap() }.getOrNull()

actual fun decodeImageBounded(bytes: ByteArray, maxSide: Int): ImageBitmap? = runCatching {
  val image = Image.makeFromEncoded(bytes)
  val longest = maxOf(image.width, image.height)
  if (longest <= maxSide) return@runCatching image.toComposeImageBitmap()
  val scale = maxSide.toFloat() / longest
  val surface = Surface.makeRasterN32Premul((image.width * scale).toInt().coerceAtLeast(1), (image.height * scale).toInt().coerceAtLeast(1))
  surface.canvas.drawImageRect(image, Rect.makeWH(surface.width.toFloat(), surface.height.toFloat()))
  surface.makeImageSnapshot().toComposeImageBitmap()
}.getOrNull()

actual fun reencodeJpeg(bytes: ByteArray, quality: Int): ByteArray? =
  runCatching { Image.makeFromEncoded(bytes).encodeToData(EncodedImageFormat.JPEG, quality)?.bytes }.getOrNull()

/** Skia's own SVG renderer, at 2 pixels per point. */
actual suspend fun rasterizeSvg(bytes: ByteArray): Pair<ImageBitmap, Float>? = withContext(Dispatchers.Default) {
  runCatching {
    val dom = SVGDOM(Data.makeFromBytes(bytes))
    val size = dom.root?.let { root ->
      val w = root.width.value.takeIf { it > 0 } ?: root.viewBox?.width ?: 300f
      val h = root.height.value.takeIf { it > 0 } ?: root.viewBox?.height ?: 150f
      w to h
    } ?: (300f to 150f)
    val scale = 2f
    val surface = Surface.makeRasterN32Premul(ceil(size.first * scale).toInt(), ceil(size.second * scale).toInt())
    dom.setContainerSize(size.first, size.second)
    surface.canvas.scale(scale, scale)
    dom.render(surface.canvas)
    surface.makeImageSnapshot().toComposeImageBitmap() to scale
  }.getOrNull()
}

actual fun relativeTimeSpan(timeMillis: Long, nowMillis: Long, abbreviated: Boolean): String {
  val delta = timeMillis - nowMillis
  val minutes = abs(delta) / 60_000
  val (n, unit) = when {
    minutes < 1 -> return if (delta <= 0) "Just now" else "In a moment"
    minutes < 60 -> minutes to if (abbreviated) "min" else "minute"
    minutes < 60 * 24 -> minutes / 60 to if (abbreviated) "hr" else "hour"
    minutes < 60 * 24 * 7 -> minutes / (60 * 24) to "day"
    else -> return DateFormat.getDateInstance(DateFormat.MEDIUM).format(timeMillis)
  }
  val phrase = "$n $unit${if (n == 1L || abbreviated && unit != "day") "" else "s"}"
  return if (delta <= 0) "$phrase ago" else "In $phrase"
}

@Composable
actual fun is24HourClock(): Boolean =
  (DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault()) as? SimpleDateFormat)?.toPattern()?.contains('H') ?: true

actual fun encodeImage(image: ImageBitmap, jpeg: Boolean): ByteArray? = runCatching {
  Image.makeFromBitmap(image.asSkiaBitmap()).encodeToData(if (jpeg) EncodedImageFormat.JPEG else EncodedImageFormat.PNG, 90)?.bytes
}.getOrNull()

actual fun imagePixelSize(bytes: ByteArray): IntSize? = runCatching {
  val image = Image.makeFromEncoded(bytes)
  IntSize(image.width, image.height)
}.getOrNull()?.takeIf { it.width > 0 && it.height > 0 }

actual fun drawCenteredLabel(canvas: Canvas, text: String, x: Float, y: Float, size: Float) {
  val font = Font(FontMgr.default.legacyMakeTypeface("", FontStyle.BOLD), size)
  val line = TextLine.make(text, font)
  val paint = org.jetbrains.skia.Paint().apply {
    color = org.jetbrains.skia.Color.WHITE
    isAntiAlias = true
  }
  canvas.nativeCanvas.drawTextLine(line, x - line.width / 2, y + line.capHeight / 2, paint)
}
