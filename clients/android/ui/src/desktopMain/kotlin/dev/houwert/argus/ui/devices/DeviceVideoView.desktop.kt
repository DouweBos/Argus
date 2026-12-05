package dev.houwert.argus.ui.devices

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import dev.houwert.argus.kit.media.MediaMessage
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import javax.swing.SwingUtilities
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.Image
import org.jetbrains.skia.ImageInfo

/** H.264 through FFmpeg and a browser's JPEGs through Skia, both on one thread of the handle's own. */
actual class DeviceVideoHandle actual constructor() {
  internal var picture by mutableStateOf<ImageBitmap?>(null)
    private set
  /** Bumped per frame: the bitmaps are reused, so the reference alone doesn't change. */
  internal var version by mutableIntStateOf(0)
    private set
  internal var isJpeg = false
    private set
  /** The latest frame's pixel size, for mapping a pointer onto the page or device; zero before one. */
  val frameSize: IntSize get() = picture?.let { IntSize(it.width, it.height) } ?: IntSize.Zero
  internal var onFirstFrame: () -> Unit = {}

  private val worker = Executors.newSingleThreadExecutor { Thread(it, "argus-video").apply { isDaemon = true } }
  private val frames = DeviceFrames()
  /** Worker-thread only. */
  private var decoder: H264Decoder? = null
  private val backlog = AtomicInteger()
  private var firstFrameSent = false
  @Volatile private var released = false

  actual fun receive(message: MediaMessage) {
    if (released) return
    when (message) {
      is MediaMessage.Config -> worker.execute {
        decoder?.close()
        decoder = runCatching { H264Decoder.open(message) }.getOrNull()
      }
      is MediaMessage.Frame -> {
        // A decoder that falls far behind shows stale frames; skip to the next keyframe instead.
        val behind = backlog.incrementAndGet() > BACKLOG_CAP && !message.keyFrame
        worker.execute {
          backlog.decrementAndGet()
          val decoder = decoder ?: return@execute
          if (behind) return@execute decoder.skipToKeyFrame()
          decoder.decode(message)?.let { show(it.width, it.height, it.bgra, jpeg = false) }
        }
      }
      is MediaMessage.Jpeg -> worker.execute {
        val image = runCatching { Image.makeFromEncoded(message.data) }.getOrNull() ?: return@execute
        val bitmap = Bitmap.makeFromImage(image)
        bitmap.readPixels(ImageInfo(image.width, image.height, ColorType.BGRA_8888, ColorAlphaType.PREMUL))?.let { show(image.width, image.height, it, jpeg = true) }
        image.close()
        bitmap.close()
      }
    }
  }

  /** Worker thread: into the next free bitmap, then onto the screen on the UI thread. */
  private fun show(width: Int, height: Int, bgra: ByteArray, jpeg: Boolean) {
    val bitmap = frames.fill(width, height, bgra) ?: return
    SwingUtilities.invokeLater {
      frames.published()
      if (released) return@invokeLater
      isJpeg = jpeg
      picture = bitmap.asComposeImageBitmap()
      version += 1
      if (!firstFrameSent) {
        firstFrameSent = true
        onFirstFrame()
      }
    }
  }

  actual fun release() {
    released = true
    worker.execute {
      decoder?.close()
      decoder = null
    }
    worker.shutdown()
  }

  private companion object { const val BACKLOG_CAP = 30 }
}

/**
 * Three bitmaps in rotation: one on screen, one handed to the UI thread, one being written. A frame
 * that arrives while the UI thread hasn't taken the last is dropped rather than torn.
 */
internal class DeviceFrames {
  private val bitmaps = arrayOfNulls<Bitmap>(3)
  private var next = 0
  private val pending = AtomicBoolean(false)

  /** The bitmap now holding [bgra], or null when the UI thread is behind. */
  fun fill(width: Int, height: Int, bgra: ByteArray): Bitmap? {
    if (!pending.compareAndSet(false, true)) return null
    val slot = next
    next = (next + 1) % bitmaps.size
    val info = ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.OPAQUE)
    val bitmap = bitmaps[slot]?.takeIf { it.width == width && it.height == height }
      ?: Bitmap().also {
        it.allocPixels(info)
        bitmaps[slot]?.close()
        bitmaps[slot] = it
      }
    bitmap.installPixels(info, bgra, width * 4)
    return bitmap
  }

  fun published() = pending.set(false)
}

/** The stream drawn to fill the view, as Android's TextureView does; a browser frame fitted inside it. */
@Composable
actual fun DeviceVideoView(handle: DeviceVideoHandle, modifier: Modifier, onFirstFrame: () -> Unit) {
  val firstFrame by rememberUpdatedState(onFirstFrame)
  handle.onFirstFrame = { firstFrame() }
  Canvas(modifier.fillMaxSize().semantics { contentDescription = "Live device picture" }) {
    handle.version
    val image = handle.picture ?: return@Canvas
    val (width, height) = if (handle.isJpeg) fitted(image.width, image.height, size.width, size.height) else size.width to size.height
    drawImage(
      image,
      dstOffset = IntOffset(((size.width - width) / 2).toInt(), ((size.height - height) / 2).toInt()),
      dstSize = IntSize(width.toInt(), height.toInt()),
      filterQuality = FilterQuality.Medium,
    )
  }
}

internal fun fitted(imageWidth: Int, imageHeight: Int, boxWidth: Float, boxHeight: Float): Pair<Float, Float> {
  if (imageWidth <= 0 || imageHeight <= 0) return 0f to 0f
  val scale = minOf(boxWidth / imageWidth, boxHeight / imageHeight)
  return imageWidth * scale to imageHeight * scale
}
