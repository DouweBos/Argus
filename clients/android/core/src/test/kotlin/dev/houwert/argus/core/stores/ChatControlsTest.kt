package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.bool
import dev.houwert.argus.core.support.decode
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.RemoteMessageQuoteRole
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Test

// Replying to a message, switching runner in place, and muting notifications.
class ChatControlsTest {
  private val quote = MessageQuote("m1", "the plan")

  @Test fun aReplySendsItsQuote() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.AgentsSend, """{"accepted":true,"queued":false}""")
    backend.reply(Methods.AgentsTranscript, """{"messages":[]}""")
    attach(store, backend)

    store.sendMessage("a1", "do it", quote = quote)

    val sent = assertNotNull(backend.params(Methods.AgentsSend)?.get("quote") as? JsonObject)
    assertEquals("m1", sent.string("message_id"))
    assertEquals("the plan", sent.string("text"))
  }

  @Test fun aSendingReplyShowsItsQuoteAndAFailedOneKeepsIt() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.hold(Methods.AgentsSend)
    backend.fail(Methods.AgentsSend)
    attach(store, backend)

    val send = launch { store.sendMessage("a1", "do it", quote = quote) }
    runCurrent()
    val bubble = assertNotNull(store.optimisticByAgent.value["a1"]?.single())
    assertEquals("the plan", bubble.quote?.text)
    assertEquals(RemoteMessageQuoteRole.assistant, bubble.quote?.role)
    backend.release(Methods.AgentsSend)
    send.join()
    assertEquals(quote, store.failedByAgent.value["a1"]?.single()?.quote)
  }

  @Test fun aQueuedReplyCarriesItsQuote() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.AgentsQueueAdd, """{"accepted":true}""")
    backend.reply(Methods.AgentsQueueList, """{"messages":[]}""")
    attach(store, backend)

    store.queueMessage("a1", "later", emptyList(), "later", quote)

    assertEquals("m1", (backend.params(Methods.AgentsQueueAdd)?.get("quote") as? JsonObject)?.string("message_id"))
  }

  @Test fun aPlainSendHasNoQuote() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.AgentsSend, """{"accepted":true,"queued":false}""")
    backend.reply(Methods.AgentsTranscript, """{"messages":[]}""")
    attach(store, backend)

    store.sendMessage("a1", "hi")

    val quote = backend.params(Methods.AgentsSend)?.get("quote")
    assertTrue(quote == null || quote == JsonNull)
  }

  @Test fun switchingRunnerSaysWhetherItWaitsForTheReply() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.AgentsSwitchRunner, """{"deferred":true}""")
    attach(store, backend)

    assertTrue(store.switchRunner("a1", "codex", "gpt-5.5"))
    val params = assertNotNull(backend.params(Methods.AgentsSwitchRunner))
    assertEquals("a1", params.string("agent_id"))
    assertEquals("codex", params.string("runner_id"))
    assertEquals("gpt-5.5", params.string("model"))

    backend.reply(Methods.AgentsSwitchRunner, """{"deferred":false}""")
    assertFalse(store.switchRunner("a1", "codex", null))
  }

  private fun session(muted: String) = decode(
    RemoteSession.serializer(),
    """{"id":"s-1","kind":"worktree","branch":"feat","repo_root":"/r","status":"ready"$muted}""",
  )

  @Test fun mutingASessionShowsAtOnceAndUndoesOnFailure() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.SessionsSetMuted, """{"accepted":true}""")
    attach(store, backend)
    store._sessionsByRepo.value = mapOf("/r" to listOf(session(""","notifications_muted":false""")))

    store.setSessionMuted("s-1", true)
    assertEquals(true, store.sessionsByRepo.value["/r"]?.single()?.notificationsMuted)
    assertEquals("s-1", backend.params(Methods.SessionsSetMuted)?.string("session_id"))
    assertEquals(true, backend.params(Methods.SessionsSetMuted)?.bool("muted"))

    backend.fail(Methods.SessionsSetMuted)
    store.setSessionMuted("s-1", false)
    assertEquals(true, store.sessionsByRepo.value["/r"]?.single()?.notificationsMuted)
  }

  @Test fun anOlderHostOffersNoMute() {
    assertFalse(session("").canMute)
    assertTrue(session(""","notifications_muted":false""").canMute)
  }

  @Test fun mutingAProjectNamesItsRoot() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.ProjectsList, """{"projects":[{"repo_root":"/a","name":"a","notifications_muted":false}]}""")
    backend.reply(Methods.ProjectsSetMuted, """{"accepted":true}""")
    attach(store, backend)
    store.refreshProjects()

    store.setProjectMuted("/a", true)
    assertEquals(true, store.projects.value.single().notificationsMuted)
    assertEquals("/a", backend.params(Methods.ProjectsSetMuted)?.string("repo_root"))
  }
}
