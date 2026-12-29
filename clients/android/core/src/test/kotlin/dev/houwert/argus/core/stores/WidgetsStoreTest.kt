package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Events
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.WidgetComposeIntent
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Test

class WidgetsStoreTest {
  private fun widget(id: String, status: String = "ok") =
    """{"id":"$id","title":"Widget $id","accent":"blue","sizes":["small","medium"],"layout":{"type":"text"},"link":null,
      |"source":{"kind":"none","data":null},"refresh_minutes":15,"prompt":null,"template_id":null,"source_label":"Static",
      |"status":"$status","error":null,"refreshed_at":1000,"view":{"type":"text","text":"hi"},"resolved_link":null,
      |"created_at":0,"updated_at":0}""".trimMargin()

  private val template =
    """{"id":"ci-main","title":"CI on main","description":"Last run per workflow","prompt":"CI on main","source_label":"GitHub",
      |"accent":"green","sizes":["small"],"view":{"type":"badge","text":"passing","tone":"ok"}}""".trimMargin()

  private fun TestScope.attached(): Triple<WidgetsStore, HostStore, FakeBackend> {
    val host = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(host, backend)
    backend.reply(Methods.WidgetsList, """{"widgets":[${widget("a")}]}""")
    backend.reply(Methods.WidgetsTemplates, """{"templates":[$template]}""")
    return Triple(WidgetsStore(host), host, backend)
  }

  @Test fun loadsWidgetsAndTemplatesOnce() = runTest {
    val (store, _, backend) = attached()
    store.refresh()
    store.refresh()
    assertEquals(listOf("a"), store.widgets.value.map { it.id })
    assertEquals(listOf("ci-main"), store.templates.value.map { it.id })
    assertTrue(store.loaded.value)
    assertEquals(2, backend.count(Methods.WidgetsList))
    assertEquals(1, backend.count(Methods.WidgetsTemplates))
  }

  @Test fun theChangedEventReplacesTheList() = runTest {
    val (store, _, backend) = attached()
    store.refresh()
    backend.emit(Events.WidgetsChanged.name, payload = """{"widgets":[${widget("a", "refreshing")},${widget("b")}]}""")
    runCurrent()
    assertEquals(listOf("a", "b"), store.widgets.value.map { it.id })
    assertEquals(WidgetStatus.refreshing, store.widget("a")?.status)
  }

  @Test fun refreshAndDeleteUpdateTheList() = runTest {
    val (store, _, backend) = attached()
    store.refresh()
    backend.reply(Methods.WidgetsRefresh, """{"widget":${widget("a", "failed")}}""")
    store.refreshWidget("a")
    assertEquals("a", backend.params(Methods.WidgetsRefresh)?.string("widget_id"))
    assertEquals(WidgetStatus.failed, store.widget("a")?.status)
    backend.reply(Methods.WidgetsDelete, """{"accepted":true}""")
    store.delete("a")
    assertTrue(store.widgets.value.isEmpty())
    assertTrue(store.busy.value.isEmpty())
  }

  @Test fun composeOpensTheAssistant() = runTest {
    val (store, host, backend) = attached()
    backend.reply(Methods.WidgetsCompose, """{"agent_id":"ag","session_id":"s"}""")
    backend.reply(Methods.AssistantChanges, """{"changes":[]}""")
    val opened = store.compose(WidgetComposeIntent.template, templateId = "ci-main")
    assertNotNull(opened)
    assertEquals("ag", host.assistant.value?.agentId)
    val params = backend.params(Methods.WidgetsCompose)
    assertEquals("template", params?.string("intent"))
    assertEquals("ci-main", params?.string("template_id"))
    assertEquals("android", params?.string("client"))
  }

  @Test fun aFailedComposeSaysWhy() = runTest {
    val (store, host, backend) = attached()
    backend.fail(Methods.WidgetsCompose)
    assertNull(store.compose(WidgetComposeIntent.new))
    assertNull(host.assistant.value)
    assertEquals("Couldn't open the Assistant: scripted failure", store.error.value)
  }
}
