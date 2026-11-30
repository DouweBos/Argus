package dev.houwert.argus.core.stores

import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.settle
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.EventsTypes
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.runTest
import org.junit.Test

class StreamingDraftTest {
  private fun delta(id: String, offset: Long, text: String, kind: EventsTypes.AgentDraftPayloadDraftKind = EventsTypes.AgentDraftPayloadDraftKind.text) =
    EventsTypes.AgentDraftPayloadDraft(id, kind, offset, text)

  private fun apply(held: StreamingDraft?, vararg deltas: EventsTypes.AgentDraftPayloadDraft?) =
    deltas.fold(held) { draft, d -> StreamingDraft.applying(draft, d) }

  @Test fun appendsAtTheOffset() {
    val draft = apply(null, delta("b1", 0, "Hel"), delta("b1", 3, "lo"), delta("b1", 5, " world"))
    assertEquals(StreamingDraft("b1", StreamingDraft.Kind.Text, "Hello world"), draft)
  }

  @Test fun anOffsetInsideTheHeldTextRewritesFromThere() {
    assertEquals("Help", apply(null, delta("b1", 0, "Hello"), delta("b1", 3, "p"))?.text)
  }

  @Test fun aNewIdReplacesTheHeldDraft() {
    val draft = apply(null, delta("b1", 0, "thinking it over", EventsTypes.AgentDraftPayloadDraftKind.thinking), delta("b2", 0, "Done"))
    assertEquals(StreamingDraft("b2", StreamingDraft.Kind.Text, "Done"), draft)
  }

  @Test fun aGapDropsTheDraft() {
    assertNull(apply(null, delta("b1", 0, "Hel"), delta("b1", 9, "lo")))
  }

  @Test fun aNewIdMidBlockDropsTheDraftUntilTheNextBlock() {
    val held = apply(null, delta("b1", 0, "Hel"))
    assertNull(apply(held, delta("b2", 4, "more")))
    assertEquals("Next", apply(held, delta("b2", 4, "more"), delta("b3", 0, "Next"))?.text)
  }

  @Test fun nullClears() {
    assertNull(apply(null, delta("b1", 0, "Hello"), null))
  }

  @Test fun offsetsCountUtf16UnitsSoEmojiSplitCleanly() {
    // "Hi 👋" is five UTF-16 units: the wave is a surrogate pair.
    val draft = apply(null, delta("b1", 0, "Hi 👋"), delta("b1", 5, " there 🎉"), delta("b1", 14, "!"))
    assertEquals("Hi 👋 there 🎉!", draft?.text)
    assertNull(apply(draft, delta("b1", 16, "x")))
  }

  @Test fun theStoreHoldsDraftsApartAndDropsThemWhenTheAgentSettles() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend(HostBackendKind.Gateway)
    attach(store, backend)
    backend.emit("agent.status", payload = """{"agent_id":"a1","session_id":"s1","status":"running"}""")
    backend.emit("agent.draft", "a1", """{"agent_id":"a1","draft":{"id":"b1","kind":"text","offset":0,"text":"Hel"}}""")
    backend.emit("agent.draft", "a1", """{"agent_id":"a1","draft":{"id":"b1","kind":"text","offset":3,"text":"lo"}}""")
    settle()
    assertEquals("Hello", store.draftsByAgent.value["a1"]?.text)
    assertNull(store.messagesByAgent.value["a1"])

    backend.emit("agent.draft", "a1", """{"agent_id":"a1","draft":null}""")
    settle()
    assertNull(store.draftsByAgent.value["a1"])

    backend.emit("agent.draft", "a1", """{"agent_id":"a1","draft":{"id":"b2","kind":"thinking","offset":0,"text":"Hmm"}}""")
    settle()
    assertEquals(StreamingDraft.Kind.Thinking, store.draftsByAgent.value["a1"]?.kind)
    backend.emit("agent.status", payload = """{"agent_id":"a1","session_id":"s1","status":"idle"}""")
    settle()
    assertNull(store.draftsByAgent.value["a1"])
  }

  @Test fun aDroppedConnectionClearsEveryDraft() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend(HostBackendKind.Gateway)
    attach(store, backend)
    backend.emit("agent.draft", "a1", """{"agent_id":"a1","draft":{"id":"b1","kind":"text","offset":0,"text":"Hel"}}""")
    settle()
    assertEquals("Hel", store.draftsByAgent.value["a1"]?.text)
    backend.emitState(Transport.State.Offline)
    settle()
    assertNull(store.draftsByAgent.value["a1"])
  }
}
