package dev.houwert.argus.ui.composer

import java.awt.Desktop
import java.awt.image.BufferedImage
import java.awt.image.DataBufferByte
import java.io.ByteArrayOutputStream
import java.io.File
import javax.imageio.ImageIO
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.bytedeco.ffmpeg.avcodec.AVCodecContext
import org.bytedeco.ffmpeg.avformat.AVFormatContext
import org.bytedeco.ffmpeg.avformat.AVInputFormat
import org.bytedeco.ffmpeg.avutil.AVDictionary
import org.bytedeco.ffmpeg.avutil.AVFrame
import org.bytedeco.ffmpeg.global.avcodec
import org.bytedeco.ffmpeg.global.avformat
import org.bytedeco.ffmpeg.global.avutil
import org.bytedeco.ffmpeg.global.swscale
import org.bytedeco.javacpp.BytePointer
import org.bytedeco.javacpp.DoublePointer
import org.bytedeco.javacpp.IntPointer
import org.bytedeco.javacpp.PointerPointer

/**
 * A dropped or picked video's first frame, square-cropped to a small JPEG, and its length, through
 * the FFmpeg the app already bundles for device mirroring; null when no frame can be read.
 */
internal object DesktopVideoPreview {
  private const val SIDE = 256
  /** Enough to reach the first picture past leading audio or metadata packets. */
  private const val MAX_PACKETS = 2_000

  fun read(file: File): VideoPreview? = runCatching {
    val format = AVFormatContext(null)
    if (avformat.avformat_open_input(format, file.absolutePath, null as AVInputFormat?, null as AVDictionary?) < 0) return null
    try {
      if (avformat.avformat_find_stream_info(format, null as PointerPointer<*>?) < 0) return null
      val index = avformat.av_find_best_stream(format, avutil.AVMEDIA_TYPE_VIDEO, -1, -1, null as PointerPointer<*>?, 0)
      if (index < 0) return null
      val parameters = format.streams(index).codecpar()
      val codec = avcodec.avcodec_find_decoder(parameters.codec_id()) ?: return null
      val context = avcodec.avcodec_alloc_context3(codec) ?: return null
      try {
        if (avcodec.avcodec_parameters_to_context(context, parameters) < 0) return null
        if (avcodec.avcodec_open2(context, codec, null as PointerPointer<*>?) < 0) return null
        val frame = firstFrame(format, context, index) ?: return null
        val duration = format.duration().takeIf { it > 0 }?.let { it / avutil.AV_TIME_BASE.toDouble() }
        VideoPreview(jpeg(frame), duration)
      } finally {
        avcodec.avcodec_free_context(context)
      }
    } finally {
      avformat.avformat_close_input(format)
    }
  }.getOrNull()

  private fun firstFrame(format: AVFormatContext, context: AVCodecContext, index: Int): BufferedImage? {
    val packet = avcodec.av_packet_alloc()
    val frame = avutil.av_frame_alloc()
    try {
      var packets = 0
      while (packets++ < MAX_PACKETS && avformat.av_read_frame(format, packet) >= 0) {
        val sent = if (packet.stream_index() == index) avcodec.avcodec_send_packet(context, packet) else -1
        avcodec.av_packet_unref(packet)
        if (sent >= 0 && avcodec.avcodec_receive_frame(context, frame) == 0) return square(frame)
      }
      // Drain: a short clip's only picture can still be inside the decoder.
      avcodec.avcodec_send_packet(context, null)
      return if (avcodec.avcodec_receive_frame(context, frame) == 0) square(frame) else null
    } finally {
      avcodec.av_packet_free(packet)
      avutil.av_frame_free(frame)
    }
  }

  /** Scaled so its short side is [SIDE] (never up), then centre-cropped to a square. */
  private fun square(frame: AVFrame): BufferedImage? {
    val width = frame.width()
    val height = frame.height()
    if (width <= 0 || height <= 0) return null
    val scale = minOf(1.0, SIDE.toDouble() / minOf(width, height))
    val w = maxOf(1, (width * scale).toInt())
    val h = maxOf(1, (height * scale).toInt())
    val scaler = swscale.sws_getContext(
      width, height, frame.format(), w, h, avutil.AV_PIX_FMT_BGR24, swscale.SWS_BILINEAR, null, null, null as DoublePointer?,
    ) ?: return null
    val size = w * h * 3
    val output = BytePointer(avutil.av_malloc(size.toLong())).capacity(size.toLong())
    try {
      val planes = PointerPointer<BytePointer>(4).put(0L, output)
      val strides = IntPointer(4L).put(0L, w * 3)
      swscale.sws_scale(scaler, frame.data(), frame.linesize(), 0, height, planes, strides)
      val image = BufferedImage(w, h, BufferedImage.TYPE_3BYTE_BGR)
      output.position(0).get((image.raster.dataBuffer as DataBufferByte).data, 0, size)
      val side = minOf(w, h)
      return image.getSubimage((w - side) / 2, (h - side) / 2, side, side)
    } finally {
      swscale.sws_freeContext(scaler)
      avutil.av_free(output)
    }
  }

  private fun jpeg(image: BufferedImage): ByteArray {
    val copy = BufferedImage(image.width, image.height, BufferedImage.TYPE_INT_RGB)
    copy.createGraphics().apply { drawImage(image, 0, 0, null); dispose() }
    return ByteArrayOutputStream().use { out ->
      ImageIO.write(copy, "jpg", out)
      out.toByteArray()
    }
  }

  /** Opens the video in the system's default app: the desktop viewer can't play video. */
  suspend fun play(source: String) = withContext(Dispatchers.IO) {
    runCatching { Desktop.getDesktop().open(File(source)) }
  }
}
