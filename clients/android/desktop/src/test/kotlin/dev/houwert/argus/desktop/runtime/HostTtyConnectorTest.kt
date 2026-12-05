package dev.houwert.argus.desktop.runtime

import com.jediterm.core.util.TermSize
import dev.houwert.argus.core.terminals.TerminalFeed
import dev.houwert.argus.desktop.runtime.terminal.HostTtyConnector
import kotlin.concurrent.thread
import kotlin.test.Test
import kotlin.test.assertEquals

class HostTtyConnectorTest {
  private fun read(connector: HostTtyConnector): String {
    val buffer = CharArray(64)
    val count = connector.read(buffer, 0, buffer.size)
    return if (count < 0) "<closed>" else String(buffer, 0, count)
  }

  @Test fun aCharacterSplitAcrossChunksArrivesWhole() {
    val connector = HostTtyConnector("Shell", {}, { _, _ -> })
    val bytes = "héllo".toByteArray()
    connector.accept(TerminalFeed.Output.Data(bytes.copyOfRange(0, 2)))
    connector.accept(TerminalFeed.Output.Data(bytes.copyOfRange(2, bytes.size)))
    assertEquals("héllo", read(connector) + if (connector.ready()) read(connector) else "")
  }

  @Test fun aReplayClearsTheScreenFirst() {
    val connector = HostTtyConnector("Shell", {}, { _, _ -> })
    connector.accept(TerminalFeed.Output.Reset)
    assertEquals("\u001bc\u001b[3J", read(connector))
  }

  @Test fun keysAndSizeGoBackToThePty() {
    val written = mutableListOf<String>()
    var size: Pair<Int, Int>? = null
    val connector = HostTtyConnector("Shell", { written += String(it) }, { cols, rows -> size = cols to rows })
    connector.write("ls\r")
    connector.resize(TermSize(120, 40))
    assertEquals(listOf("ls\r"), written)
    assertEquals(120 to 40, size)
  }

  @Test fun closingWakesABlockedRead() {
    val connector = HostTtyConnector("Shell", {}, { _, _ -> })
    var result = ""
    val reader = thread { result = read(connector) }
    Thread.sleep(50)
    connector.close()
    reader.join(2_000)
    assertEquals("<closed>", result)
  }
}
