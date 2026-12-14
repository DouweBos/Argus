package dev.houwert.argus.ui.platform

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.ImageBitmap

/** Encoded image bytes (PNG, JPEG, GIF, WebP) as a bitmap; null when they aren't one. */
expect fun decodeImage(bytes: ByteArray): ImageBitmap?

/** Decoded no larger than [maxSide] pixels a side, so a huge photo can't exhaust memory. */
expect fun decodeImageBounded(bytes: ByteArray, maxSide: Int): ImageBitmap?

/** Any decodable image re-encoded as JPEG; null when it doesn't decode. */
expect fun reencodeJpeg(bytes: ByteArray, quality: Int): ByteArray?

/** An SVG drawn to a bitmap, with its pixels per dp; null when it doesn't draw. */
expect suspend fun rasterizeSvg(bytes: ByteArray): Pair<ImageBitmap, Float>?

/** "5 minutes ago", "in 2 hours", the platform's wording; [abbreviated] shortens units ("5 min. ago"). */
expect fun relativeTimeSpan(timeMillis: Long, nowMillis: Long, abbreviated: Boolean = false): String

/** Whether the user's clock shows 24-hour time. */
@Composable
expect fun is24HourClock(): Boolean

/** A bitmap encoded as JPEG (quality 90) or PNG; null when it can't be. */
expect fun encodeImage(image: androidx.compose.ui.graphics.ImageBitmap, jpeg: Boolean): ByteArray?

/** The pixel size encoded bytes decode to, without decoding them; null when they aren't an image. */
expect fun imagePixelSize(bytes: ByteArray): androidx.compose.ui.unit.IntSize?

/** A short bold label in white, centred on `x, y`, about `size` tall: a mark's number. */
expect fun drawCenteredLabel(canvas: androidx.compose.ui.graphics.Canvas, text: String, x: Float, y: Float, size: Float)
