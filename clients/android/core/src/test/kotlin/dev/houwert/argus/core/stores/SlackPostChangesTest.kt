package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test

class SlackPostChangesTest {
  private val post = SlackPostRef("th", "1712.5", "Staging is back.", 10.0, null)

  @Test fun anEditSendsTheNewTextAndRefetchesThreads() = runTest {
    val host = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(host, backend)
    backend.reply(Methods.TeammatesEditSlackPost, """{"accepted":true}""")
    backend.reply(Methods.TeammatesThreads, """{"threads":[]}""")
    val store = TeammatesStore(host)

    assertNull(store.editSlackPost("t", post, "Staging is back up."))
    val sent = backend.params(Methods.TeammatesEditSlackPost)!!
    assertEquals("th", sent["thread_id"]!!.jsonPrimitive.content)
    assertEquals("1712.5", sent["ts"]!!.jsonPrimitive.content)
    assertEquals("Staging is back up.", sent["text"]!!.jsonPrimitive.content)
    assertEquals(Methods.TeammatesThreads.name, backend.calls.last().name)
  }

  @Test fun aRefusalComesBackAsTheHostsSentence() = runTest {
    val host = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(host, backend)
    backend.fail(Methods.TeammatesDeleteSlackPost, Exception("Slack won't delete a message that old."))
    val store = TeammatesStore(host)

    assertEquals("Slack won't delete a message that old.", store.deleteSlackPost("t", post))
    assertEquals(listOf(Methods.TeammatesDeleteSlackPost.name), backend.calls.map { it.name })
  }
}
