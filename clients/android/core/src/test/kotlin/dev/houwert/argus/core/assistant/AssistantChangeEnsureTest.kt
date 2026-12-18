package dev.houwert.argus.core.assistant

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.ensureAssistantChange
import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlinx.coroutines.test.runTest
import org.junit.Test

class AssistantChangeEnsureTest {
  @Test fun loadsAnUnknownChangeOnce() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(
      Methods.AssistantChanges,
      """{"changes":[{"id":"c1","kind":"setting","action":"update","scope":"project","repo_root":"/r","subject":null,"deltas":[],"undoable":true,"undone":false,"at":1}]}""",
    )
    attach(store, backend)

    store.ensureAssistantChange("c1")
    assertNotNull(store.assistantChanges.value["c1"])
    store.ensureAssistantChange("c1")
    store.ensureAssistantChange("gone")
    store.ensureAssistantChange("gone")
    assertEquals(2, backend.count(Methods.AssistantChanges.name))
  }
}
