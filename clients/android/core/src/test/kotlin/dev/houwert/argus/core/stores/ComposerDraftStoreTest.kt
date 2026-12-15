package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.settle
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChange
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChangeKind
import dev.houwert.argus.kit.protocol.generated.ComposerDraftClient
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Test

class ComposerDraftStoreTest {
  private val draft = """{"agent_id":"a1","text":"hi","text_rev":3,"updated_at":1,"images":[],"picked_elements":[]}"""

  @Test fun `an agent's composer draft change reaches the open composers`() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(store, backend)
    val heard = mutableListOf<ComposerDraftChange>()
    backgroundScope.launch { store.composerDraftChanges.collect { heard += it } }
    settle()
    backend.emit("agent.composer_draft", "a1", """{"agent_id":"a1","kind":"text","origin":"o","updated_at":2,"text":"yo","text_rev":4}""")
    settle()
    assertEquals(listOf(ComposerDraftChangeKind.text), heard.map { it.kind })
    assertEquals("yo", heard.single().text)
    assertEquals(4L, heard.single().textRev)
  }

  @Test fun `a reconnect is announced so the composer can merge again`() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    var reconnects = 0
    backgroundScope.launch { store.reconnects.collect { reconnects++ } }
    settle()
    attach(store, backend)
    settle()
    assertEquals(1, reconnects)
    backend.emitState(Transport.State.Connecting)
    backend.emitState(Transport.State.Ready)
    settle()
    assertEquals(2, reconnects)
  }

  @Test fun `a text write names its composer and client`() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(store, backend)
    backend.reply(Methods.AgentsDraftSetText, """{"draft":$draft}""")
    val answer = store.setComposerDraftText("a1", "hi", DraftWriter("origin-1", ComposerDraftClient.android))
    assertEquals(3L, answer.textRev)
    val params = backend.params(Methods.AgentsDraftSetText)!!
    assertEquals("origin-1", params.string("origin"))
    assertEquals("android", params.string("client"))
    assertEquals("hi", params.string("text"))
  }

  @Test fun `with no connection a draft call throws rather than reporting`() = runTest {
    val store = HostStore(backgroundScope)
    assertFailsWith<Exception> { store.getComposerDraft("a1") }
    assertEquals(null, store.lastError.value)
  }
}
