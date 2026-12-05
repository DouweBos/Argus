package dev.houwert.argus.ui.platform

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.text.format.DateFormat
import android.text.format.DateUtils
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.ImageBitmap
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
