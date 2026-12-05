package dev.houwert.argus.core.terminals

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.kit.protocol.generated.Commands
import java.util.Base64
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class TerminalsStoreTest {
  private fun b64(text: String) = Base64.getEncoder().encodeToString(text.toByteArray())

  private fun TestScope.store(backend: FakeBackend) = TerminalsStore(this, { backend })

  @Test fun opensOneShellWhenTheSessionHasNone() = runTest(StandardTestDispatcher()) {
    val backend = FakeBackend()
    backend.reply(Commands.ReadArgusConfig, """{"setup":{"copy":[],"symlink":[],"commands":[]},"terminals":[],"workspace_env":[],"run":[],"browser_presets":[],"protected_branches":[]}""")
    backend.reply(Commands.ListTerminals, "[]")
    backend.reply(Commands.CreateTerminal, "\"t1\"")
    val store = store(backend)
    store.open("s1", "/repo")
    assertEquals(listOf("Shell 1"), store.tabs("s1").map { it.title })
    assertEquals("t1", store.active("s1")?.id)
    assertTrue("terminal:t1" to true in backend.subscriptions)
  }

  @Test fun replaysScrollbackThenStreamsLiveBytesOnce() = runTest(StandardTestDispatcher()) {
    val backend = FakeBackend()
    backend.reply(Commands.TerminalScrollback, """{"data":"${b64("hello ")}","exited":false,"truncated":false}""")
    backend.responseSeq = 5
    val store = store(backend)
    val shown = StringBuilder()
    store.attach("t1") { if (it is TerminalFeed.Output.Data) shown.append(String(it.bytes)) }
    store.ipc("terminal:data:t1", listOf(JsonPrimitive(b64("early"))), 4)
    advanceUntilIdle()
    store.ipc("terminal:data:t1", listOf(JsonPrimitive(b64("world"))), 6)
    assertEquals("hello world", shown.toString())
  }

  @Test fun anExitedShellClosesButARunKeepsItsOutput() = runTest(StandardTestDispatcher()) {
    val backend = FakeBackend()
    backend.reply(Commands.CreateRunTerminal, """{"dependencies":[],"sessionId":"r1","started":true,"title":"Dev"}""")
    backend.reply(Commands.TerminalScrollback, """{"data":"","exited":false,"truncated":false}""")
    backend.reply(Commands.CreateTerminal, "\"t1\"")
    val store = store(backend)
    store.run("Dev", "s1")
    store.newShell("s1")
    store.ipc("terminal:exit:t1", listOf(JsonPrimitive(0)), 1)
    store.ipc("terminal:exit:r1", listOf(JsonPrimitive(1)), 2)
    assertEquals(listOf("r1"), store.tabs("s1").map { it.id })
    assertEquals(1, store.tab("r1")?.exitCode)
    assertNull(store.running("Dev", "s1"))
  }

  @Test fun anAgentsRunIsRevealed() = runTest(StandardTestDispatcher()) {
    val backend = FakeBackend()
    backend.reply(Commands.TerminalScrollback, """{"data":"","exited":false,"truncated":false}""")
    val store = store(backend)
    val payload = buildJsonObject {
      put("sessionId", "s1")
      put("title", "Dev")
      put("terminalSessionId", "r9")
      putJsonArray("dependencies") {}
    }
    store.ipc("run:triggered", listOf(payload), 1)
    advanceUntilIdle()
    assertEquals("r9", store.revealed.value?.terminalId)
    assertEquals("Dev", store.running("Dev", "s1")?.title)
  }

  @Test fun writesKeepTheirOrder() = runTest(StandardTestDispatcher()) {
    val backend = FakeBackend()
    val store = store(backend)
    store.write("t1", "a".toByteArray())
    store.write("t1", "b".toByteArray())
    advanceUntilIdle()
    assertEquals(listOf(b64("a"), b64("b")), backend.calls(Commands.TerminalWrite.name).map { (it.params as kotlinx.serialization.json.JsonObject)["data"]!!.let { d -> (d as JsonPrimitive).content } })
  }

  @Test fun otherChannelsAreLeftAlone() = runTest {
    val store = store(FakeBackend())
    assertEquals(false, store.ipc("setup:progress", JsonArray(emptyList()), 1))
  }
}
