package dev.houwert.argus.desktop.host

import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktopkit.host.HostLock
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

class HostNamesTest {
  @Test fun namesTheAppHoldingTheHome() {
    assertEquals("Argus (Electron)", HostLock.parse("""{"pid":10,"owner":"electron"}""")!!.appName)
    assertEquals("argus-host", HostLock.parse("""{"pid":10}""")!!.appName)
  }

  @Test fun startsTheHostTheWayItExpects() {
    val home = File("/tmp/argus-test-home")
    val config = DesktopConfig.hostConfiguration(mapOf("ARGUS_HOME" to home.path)).copy(node = "node", hostScript = File("argus-host.js"))
    assertEquals(
      listOf("node", "--max-old-space-size=8192", "argus-host.js", "--desktop", "--ui-socket", config.socketPath, "--owner-pid", "42"),
      config.arguments(42),
    )
    assertEquals(home, config.home)
  }
}
