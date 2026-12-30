package dev.houwert.argus.ui.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteMessageSource
import org.junit.Assert.assertEquals
import org.junit.Test

class TranscriptMessageBadgeTest {
  @Test
  fun parentCallbackBadge() {
    val source = RemoteMessageSource(kind = "mcp", tool = "parent_callback", parentLabel = "Argus")
    assertEquals("Argus · Child agents", messageSourceBadge(source))
  }

  @Test
  fun agentMessageBadgeNamesItsSender() {
    assertEquals(
      "Fix login → send_agent_message",
      messageSourceBadge(RemoteMessageSource(kind = "mcp", tool = "send_agent_message", parentLabel = "Fix login")),
    )
    assertEquals("MCP · spawn_agent", messageSourceBadge(RemoteMessageSource(kind = "mcp", tool = "spawn_agent")))
  }
}
