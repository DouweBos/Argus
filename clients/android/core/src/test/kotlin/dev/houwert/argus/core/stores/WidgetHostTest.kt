package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusAwaiting
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import org.junit.Assert.assertEquals
import org.junit.Test

class WidgetHostTest {
  private fun agent(id: String, status: RemoteAgentStatusStatus, awaiting: RemoteAgentStatusAwaiting? = null) =
    RemoteAgentStatus(agentId = id, sessionId = "s-$id", title = "Agent $id", status = status, awaiting = awaiting, lastActivityAt = 1000.0)

  @Test fun waitingFirstAndOnlyLiveAgents() {
    val rows = widgetAgents(
      listOf(
        agent("run", RemoteAgentStatusStatus.running),
        agent("idle", RemoteAgentStatusStatus.idle),
        agent("ask", RemoteAgentStatusStatus.requiresAction, RemoteAgentStatusAwaiting.permission),
      ),
      hostId = "h1",
    )
    assertEquals(listOf("ask", "run"), rows.map { it.id })
    assertEquals("argus://sessions/s-run/agents/run?host=h1&src=widget", rows[1].url)
  }

  @Test fun cutsAtTheLimit() {
    val rows = widgetAgents((1..12).map { agent("a$it", RemoteAgentStatusStatus.running) }, "h")
    assertEquals(WIDGET_AGENT_LIMIT, rows.size)
  }

  private fun custom(link: String?) = dev.houwert.argus.kit.protocol.ProtocolJson.json.decodeFromString(
    dev.houwert.argus.kit.protocol.generated.CustomWidget.serializer(),
    """{"id":"w1","title":"CI","accent":"green","sizes":["small"],"layout":{"type":"text"},"link":null,
      |"source":{"kind":"none","data":null},"refresh_minutes":15,"prompt":null,"template_id":null,"source_label":"GitHub",
      |"status":"ok","error":null,"refreshed_at":5,"view":null,"resolved_link":${link?.let { "\"$it\"" } ?: "null"},
      |"created_at":0,"updated_at":0}""".trimMargin(),
  )

  @Test fun aCustomWidgetOpensItsLinkOrItsRow() {
    assertEquals("argus://widgets/w1?host=h1&src=widget", widgetCustom(custom(null), "h1").url)
    assertEquals("https://github.com/o/r/actions", widgetCustom(custom("https://github.com/o/r/actions"), "h1").url)
    assertEquals("argus://sessions/s1/agents?host=h1&src=widget", widgetCustom(custom("argus://sessions/s1/agents"), "h1").url)
  }
}
