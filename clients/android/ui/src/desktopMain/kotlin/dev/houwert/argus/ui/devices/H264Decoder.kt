package dev.houwert.argus.ui.devices

import dev.houwert.argus.kit.media.AvccDescription
import dev.houwert.argus.kit.media.MediaMessage
import org.bytedeco.ffmpeg.avcodec.AVCodecContext
import org.bytedeco.ffmpeg.avcodec.AVPacket
import org.bytedeco.ffmpeg.avutil.AVFrame
import org.bytedeco.ffmpeg.global.avcodec
import org.bytedeco.ffmpeg.global.avutil
import org.bytedeco.ffmpeg.global.swscale
import org.bytedeco.ffmpeg.swscale.SwsContext
import org.bytedeco.javacpp.BytePointer
import org.bytedeco.javacpp.DoublePointer
import org.bytedeco.javacpp.IntPointer
import org.bytedeco.javacpp.PointerPointer

/**
 * One FFmpeg H.264 session, fed exactly what Android's MediaCodec gets: the avcC description's
 * parameter sets as Annex B, then each access unit converted to Annex B. Frames come out as BGRA.
 * Not thread-safe: one decoder thread owns it.
 */
internal class H264Decoder private constructor(private val context: AVCodecContext, private val nalLengthSize: Int) : AutoCloseable {
  /** One decoded picture, its pixels in [DeviceFrames]' layout. */
  class Picture(val width: Int, val height: Int, val bgra: ByteArray)

  private val packet: AVPacket = avcodec.av_packet_alloc()
  private val frame: AVFrame = avutil.av_frame_alloc()
  private var scaler: SwsContext? = null
  private var output: BytePointer? = null
  private var outputSize = 0
  private var pixels = ByteArray(0)
  private val outputPlanes = PointerPointer<BytePointer>(4)
  private val outputStrides = IntPointer(4L)
  /** A decoder handed a delta before its first keyframe produces only artefacts. */
  private var awaitingKeyFrame = true

  /** Decode one access unit; the last picture it completes, or null (still buffering, or skipped). */
  fun decode(unit: MediaMessage.Frame): Picture? {
    if (awaitingKeyFrame) {
      if (!unit.keyFrame) return null
      awaitingKeyFrame = false
    }
    val data = AvccDescription.toAnnexB(unit.data, nalLengthSize) ?: return null
    if (avcodec.av_new_packet(packet, data.size) < 0) return null
    packet.data().put(data, 0, data.size)
    if (unit.keyFrame) packet.flags(packet.flags() or avcodec.AV_PKT_FLAG_KEY)
    // Timestamps arrive in milliseconds on the wire.
    packet.pts((unit.timestamp * 1000).toLong())
    val sent = avcodec.avcodec_send_packet(context, packet)
    avcodec.av_packet_unref(packet)
    if (sent < 0 && sent != avutil.AVERROR_EAGAIN()) {
      // A broken stream doesn't recover by itself; wait for the next keyframe.
      avcodec.avcodec_flush_buffers(context)
      awaitingKeyFrame = true
      return null
    }
    var picture: Picture? = null
    while (avcodec.avcodec_receive_frame(context, frame) == 0) picture = convert(frame)
    return picture
  }

  /** Back to waiting for a keyframe: the caller dropped frames to catch up. */
  fun skipToKeyFrame() {
    avcodec.avcodec_flush_buffers(context)
    awaitingKeyFrame = true
  }

  private fun convert(frame: AVFrame): Picture? {
    val width = frame.width()
    val height = frame.height()
    if (width <= 0 || height <= 0) return null
    scaler = swscale.sws_getCachedContext(
      scaler, width, height, frame.format(), width, height, avutil.AV_PIX_FMT_BGRA,
      swscale.SWS_BILINEAR, null, null, null as DoublePointer?,
    ) ?: return null
    val size = width * height * 4
    if (size != outputSize) {
      output?.let { avutil.av_free(it) }
      output = BytePointer(avutil.av_malloc(size.toLong())).capacity(size.toLong())
      outputSize = size
      pixels = ByteArray(size)
    }
    outputPlanes.put(0, output)
    outputStrides.put(0, width * 4)
    swscale.sws_scale(scaler, frame.data(), frame.linesize(), 0, height, outputPlanes, outputStrides)
    output!!.position(0).get(pixels, 0, size)
    return Picture(width, height, pixels)
  }

  override fun close() {
    avcodec.av_packet_free(packet)
    avutil.av_frame_free(frame)
    avcodec.avcodec_free_context(context)
    scaler?.let(swscale::sws_freeContext)
    output?.let { avutil.av_free(it) }
    scaler = null
    output = null
  }

  companion object {
    /** Null for anything but AVC, which is all this channel carries, or a description that doesn't parse. */
    fun open(config: MediaMessage.Config): H264Decoder? {
      if (!config.codec.startsWith("avc")) return null
      val parsed = AvccDescription.parse(config.description) ?: return null
      val codec = avcodec.avcodec_find_decoder(avcodec.AV_CODEC_ID_H264) ?: return null
      val context = avcodec.avcodec_alloc_context3(codec) ?: return null
      val extradata = parsed.parameterSets.indices.fold(ByteArray(0)) { acc, index -> acc + parsed.annexB(index) }
      val padded = BytePointer(avutil.av_mallocz((extradata.size + avcodec.AV_INPUT_BUFFER_PADDING_SIZE).toLong()))
      padded.put(extradata, 0, extradata.size)
      context.extradata(padded)
      context.extradata_size(extradata.size)
      context.coded_width(config.codedWidth)
      context.coded_height(config.codedHeight)
      context.flags(context.flags() or avcodec.AV_CODEC_FLAG_LOW_DELAY)
      context.thread_type(2) // FF_THREAD_SLICE: no frame-threading delay
      if (avcodec.avcodec_open2(context, codec, null as PointerPointer<*>?) < 0) {
        avcodec.avcodec_free_context(context)
        return null
      }
      return H264Decoder(context, parsed.nalUnitLengthSize)
    }
  }
}
