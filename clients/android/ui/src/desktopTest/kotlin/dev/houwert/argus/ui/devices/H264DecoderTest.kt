package dev.houwert.argus.ui.devices

import dev.houwert.argus.kit.media.MediaMessage
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class H264DecoderTest {
  /** The fixture as the host sends it: an avcC description, then length-prefixed access units. */
  private fun stream(): Pair<MediaMessage.Config, List<MediaMessage.Frame>> {
    val annexB = javaClass.getResource("/sample-64x48.h264")!!.readBytes()
    val units = nalUnits(annexB)
    val sps = units.first { it[0].toInt() and 0x1F == 7 }
    val pps = units.first { it[0].toInt() and 0x1F == 8 }
    val avcc = byteArrayOf(1, sps[1], sps[2], sps[3], 0xFF.toByte(), 0xE1.toByte()) + u16(sps.size) + sps + byteArrayOf(1) + u16(pps.size) + pps
    val frames = units.filter { it[0].toInt() and 0x1F in setOf(1, 5) }.mapIndexed { index, nal ->
      MediaMessage.Frame(7, nal[0].toInt() and 0x1F == 5, index * 100.0, u32(nal.size) + nal)
    }
    return MediaMessage.Config(7, "avc1.42c00a", 64, 48, avcc) to frames
  }

  @Test fun decodesTheHostsFramesToPictures() {
    val (config, frames) = stream()
    val decoder = assertNotNull(H264Decoder.open(config))
    val pictures = frames.mapNotNull { decoder.decode(it) }
    decoder.close()
    assertEquals(frames.size, pictures.size)
    assertEquals(64 to 48, pictures.first().width to pictures.first().height)
    assertEquals(64 * 48 * 4, pictures.first().bgra.size)
  }

  @Test fun deltasBeforeTheFirstKeyframeAreSkipped() {
    val (config, frames) = stream()
    val decoder = assertNotNull(H264Decoder.open(config))
    assertNull(decoder.decode(frames[1]))
    decoder.close()
  }

  @Test fun onlyAvcIsDecoded() {
    assertNull(H264Decoder.open(MediaMessage.Config(1, "hvc1", 64, 48, ByteArray(8))))
  }

  @Test fun browserFramesAreFittedInside() {
    assertEquals(100f to 50f, fitted(200, 100, 100f, 100f))
    assertEquals(0f to 0f, fitted(0, 0, 100f, 100f))
  }

  private fun nalUnits(data: ByteArray): List<ByteArray> {
    val starts = mutableListOf<Pair<Int, Int>>()
    var i = 0
    while (i + 3 < data.size) {
      if (data[i] == 0.toByte() && data[i + 1] == 0.toByte() && data[i + 2] == 1.toByte()) {
        starts += i to i + 3
        i += 3
      } else i++
    }
    return starts.mapIndexed { index, (_, begin) ->
      var end = if (index + 1 < starts.size) starts[index + 1].first else data.size
      while (end > begin && data[end - 1] == 0.toByte()) end--
      data.copyOfRange(begin, end)
    }
  }

  private fun u16(value: Int) = byteArrayOf((value shr 8).toByte(), value.toByte())
  private fun u32(value: Int) = byteArrayOf((value shr 24).toByte(), (value shr 16).toByte(), (value shr 8).toByte(), value.toByte())
}
