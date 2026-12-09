package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Test

class RenameAgentTest {
  private suspend fun TestScope.attached(): Pair<HostStore, FakeBackend> {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.AgentsStatus, """{"agent":{"agent_id":"a-0","session_id":"s-1","status":"idle","title":"Old"}}""")
    attach(store, backend)
    store.loadAgentStatus("a-0")
    return store to backend
  }

  @Test fun sendsTheTrimmedNameAndShowsItAtOnce() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.AgentsSetTitle, """{"accepted":true}""")

    store.renameAgent("a-0", "  Fix login  ")

    val params = backend.params(Methods.AgentsSetTitle)
    assertEquals("a-0", params?.string("agent_id"))
    assertEquals("Fix login", params?.string("title"))
    assertEquals("Fix login", store.statusByAgent.value["a-0"]?.title)
  }

  @Test fun aNamePastTheHosts80CharactersKeepsItsStart() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.AgentsSetTitle, """{"accepted":true}""")

    store.renameAgent("a-0", "a".repeat(100))

    assertEquals("a".repeat(80), backend.params(Methods.AgentsSetTitle)?.string("title"))
  }

  @Test fun aBlankNameAsksNothing() = runTest {
    val (store, backend) = attached()

    store.renameAgent("a-0", "   ")

    assertNull(backend.params(Methods.AgentsSetTitle))
    assertEquals("Old", store.statusByAgent.value["a-0"]?.title)
  }

  @Test fun aRefusedRenameKeepsTheOldName() = runTest {
    val (store, backend) = attached()
    backend.fail(Methods.AgentsSetTitle)

    store.renameAgent("a-0", "New")

    assertEquals("Old", store.statusByAgent.value["a-0"]?.title)
  }
}
