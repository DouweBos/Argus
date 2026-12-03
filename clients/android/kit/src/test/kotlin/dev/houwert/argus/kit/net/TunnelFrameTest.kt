package dev.houwert.argus.kit.net

import org.junit.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertNull

class TunnelFrameTest {
  @Test
  fun `frames match the host's layout`() {
    val frame = Transport.tunnelFrame(Transport.TUNNEL_DATA, 0x1234, byteArrayOf(7, 8))
    assertContentEquals(byteArrayOf(0, 0, 0x34, 0x12, 7, 8), frame)
  }

  @Test
  fun `parses what it writes`() {
    val parsed = Transport.parseTunnelFrame(Transport.tunnelFrame(Transport.TUNNEL_CLOSE, 0xFFFF, ByteArray(0)))!!
    assertEquals(Transport.TUNNEL_CLOSE, parsed.type)
    assertEquals(0xFFFF, parsed.id)
    assertEquals(0, parsed.payload.size)
  }

  @Test
  fun `drops a body shorter than the header`() {
    assertNull(Transport.parseTunnelFrame(byteArrayOf(0, 0, 1)))
  }
}
