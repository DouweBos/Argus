package dev.houwert.argus.desktopkit.platform

import dev.houwert.argus.kit.protocol.EventEnvelope
import dev.houwert.argus.kit.protocol.ProtocolJson
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking

class PlatformBridgeTest {
  private class Recorder : PlatformBridge.Shell {
    val calls = mutableListOf<String>()
    override fun openUrl(url: String) { synchronized(calls) { calls += "url $url" } }
    override fun openPath(path: String) { synchronized(calls) { calls += "open $path" } }
    override fun reveal(path: String) { synchronized(calls) { calls += "reveal $path" } }
  }

  private fun request(json: String) = EventEnvelope(seq = 0, event = "platform.request", payload = ProtocolJson.json.parseToJsonElement(json))

  @Test fun answersTheHostsRequests() = runBlocking {
    val shell = Recorder()
    val banners = mutableListOf<String>()
    var focused = 0
    var closed: String? = null
    val bridge = PlatformBridge(
      CoroutineScope(SupervisorJob() + Dispatchers.Default),
      appName = "App",
      notifier = { title, body, critical, actions, _ -> banners += "$title|$body|$critical|$actions" },
      focusWindow = { focused++ },
      closeDevicePopout = { closed = it },
      shell = shell,
    )
    bridge.handle(request("""{"kind":"notify","id":"n1","title":"Done","body":"Agent finished","urgency":"critical","actions":["Open"]}"""))
    bridge.handle(request("""{"kind":"notify","title":"no id"}"""))
    bridge.handle(request("""{"kind":"notify","id":"n2","body":"untitled"}"""))
    bridge.handle(request("""{"kind":"focus_ui"}"""))
    bridge.handle(request("""{"kind":"close_device_popout","key":"android:emulator-5554"}"""))
    bridge.handle(request("""{"kind":"open_external","url":"https://example.com"}"""))
    bridge.handle(request("""{"kind":"reveal_in_finder","path":"/tmp/a"}"""))
    bridge.handle(request("""{"kind":"set_mac_preferences","preferences":{}}"""))
    bridge.handle(EventEnvelope(seq = 1, event = "sessions.changed"))
    delay(300)
    assertEquals(listOf("Done|Agent finished|true|[Open]", "App|untitled|false|[]"), banners)
    assertEquals(1, focused)
    assertEquals("android:emulator-5554", closed)
    assertEquals(setOf("url https://example.com", "reveal /tmp/a"), synchronized(shell.calls) { shell.calls.toSet() })
  }
}

class DesktopShellTest {
  @Test fun revealsTheWayEachFileManagerWants() {
    assertEquals(listOf("explorer.exe", """/select,C:\a b\c.txt"""), DesktopShell.revealCommand("""C:\a b\c.txt""", DesktopShell.Os.Windows))
    assertEquals(listOf("open", "-R", "/a/b"), DesktopShell.revealCommand("/a/b", DesktopShell.Os.Mac))
    val linux = DesktopShell.revealCommand("/a/b c", DesktopShell.Os.Linux)
    assertEquals("org.freedesktop.FileManager1.ShowItems", linux[5])
    assertEquals("array:string:file:/a/b%20c", linux[6])
    assertEquals(listOf("xdg-open", "/a"), DesktopShell.openCommand("/a", DesktopShell.Os.Linux))
  }
}
