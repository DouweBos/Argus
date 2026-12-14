package dev.houwert.argus.ui.platform

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.Typeface
import android.text.format.DateFormat
import android.text.format.DateUtils
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import dev.houwert.argus.ui.mermaid.MermaidRenderer
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

actual fun decodeImage(bytes: ByteArray): ImageBitmap? =
  runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }.getOrNull()

actual fun decodeImageBounded(bytes: ByteArray, maxSide: Int): ImageBitmap? {
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
  if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
  var sample = 1
  while (maxOf(bounds.outWidth, bounds.outHeight) / sample > maxSide) sample *= 2
  val options = BitmapFactory.Options().apply { inSampleSize = sample }
  return runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.asImageBitmap() }.getOrNull()
}

actual fun reencodeJpeg(bytes: ByteArray, quality: Int): ByteArray? =
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { compress(it, Bitmap.CompressFormat.JPEG, quality) }

internal fun compress(bitmap: Bitmap, format: Bitmap.CompressFormat, quality: Int): ByteArray? {
  val out = ByteArrayOutputStream()
  return if (bitmap.compress(format, quality, out)) out.toByteArray() else null
}

actual suspend fun rasterizeSvg(bytes: ByteArray): Pair<ImageBitmap, Float>? {
  val diagram = MermaidRenderer.rasterizeSvg(bytes) ?: return null
  val bitmap = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(diagram.png, 0, diagram.png.size) } ?: return null
  return bitmap.asImageBitmap() to diagram.scale
}

actual fun relativeTimeSpan(timeMillis: Long, nowMillis: Long, abbreviated: Boolean): String =
  if (abbreviated) {
    DateUtils.getRelativeTimeSpanString(timeMillis, nowMillis, DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE).toString()
  } else {
    DateUtils.getRelativeTimeSpanString(timeMillis, nowMillis, DateUtils.MINUTE_IN_MILLIS).toString()
  }

@Composable
actual fun is24HourClock(): Boolean = DateFormat.is24HourFormat(LocalContext.current)

actual fun encodeImage(image: ImageBitmap, jpeg: Boolean): ByteArray? =
  runCatching {
    compress(
      image.asAndroidBitmap(),
      if (jpeg) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG,
      if (jpeg) 90 else 100,
    )
  }.getOrNull()

actual fun imagePixelSize(bytes: ByteArray): IntSize? {
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds) }
  return if (bounds.outWidth > 0 && bounds.outHeight > 0) IntSize(bounds.outWidth, bounds.outHeight) else null
}

actual fun drawCenteredLabel(canvas: Canvas, text: String, x: Float, y: Float, size: Float) {
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = android.graphics.Color.WHITE
    textSize = size
    typeface = Typeface.DEFAULT_BOLD
    textAlign = Paint.Align.CENTER
  }
  canvas.nativeCanvas.drawText(text, x, y - (paint.descent() + paint.ascent()) / 2, paint)
}
