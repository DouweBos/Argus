package dev.houwert.argus.kit.util

import dev.houwert.argus.kit.protocol.generated.RemoteToolCallChild
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallChildText
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallChildToolUse
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ToolCallSummaryTest {
  private fun call(id: String, name: String, children: List<RemoteToolCallChild>? = null) =
    toolCall(id, name, children = children, status = RemoteToolCallStatus.running)

  private fun text(text: String) = RemoteToolCallChild.Text(RemoteToolCallChildText("text", text))

  @Test fun previewKeepsTheNewestCallsAndCountsTheRest() {
    val children = listOf(text("Looking around.")) +
      (1..8).map { RemoteToolCallChild.ToolUse(RemoteToolCallChildToolUse("tool_use", call("c$it", "Read"))) }
    val preview = ToolCallSummary.subagentPreview(call("a", "Agent", children))
    assertEquals(listOf("c4", "c5", "c6", "c7", "c8"), preview.calls.map { it.id })
    assertEquals(3, preview.earlier)
  }

  @Test fun previewOfASubagentWithNoCallsIsEmpty() {
    val preview = ToolCallSummary.subagentPreview(call("a", "Agent", listOf(text("Thinking."))))
    assertTrue(preview.calls.isEmpty())
    assertEquals(0, preview.earlier)
  }

  @Test fun anAgentCallGoesByItsSubagentType() {
    assertEquals("Explore", ToolCallSummary.label("Agent", mapOf("subagent_type" to str("Explore"))))
    assertEquals("Agent", ToolCallSummary.label("Agent", emptyMap()))
    assertEquals("Read", ToolCallSummary.label("Read", emptyMap()))
  }

  @Test fun askingATeammateGoesByItsHandleAndSummarisesTheQuestion() {
    val input = mapOf("handle" to str("@ci-fixer"), "message" to str("Is the iOS timeout on main the flaky one?"))
    val running = toolCall("t", ToolCallSummary.ASK_TEAMMATE, input = input, status = RemoteToolCallStatus.running)
    assertEquals("Asking @ci-fixer…", ToolCallSummary.label(running))
    assertEquals("Asking @ci-fixer…", ToolCallSummary.label(running.copy(status = RemoteToolCallStatus.pending)))
    assertEquals("Asked @ci-fixer", ToolCallSummary.label(running.copy(status = RemoteToolCallStatus.done)))
    assertEquals("Is the iOS timeout on main the flaky one?", ToolCallSummary.summary(running.name, running.input))
  }

  @Test fun aHandOffLinksToTheConversationItsAnswerEndsWith() {
    val answer = "Yes, see [the run](argus://teammates/t-other) for why.\n\n" +
      "[Conversation with @ci-fixer](argus://teammates/t-ci/threads/th-1)"
    val call = toolCall("t", ToolCallSummary.ASK_TEAMMATE, resultBlocks = listOf(RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", answer))))
    assertEquals("argus://teammates/t-ci/threads/th-1", ToolCallSummary.teammateConversation(call))
    assertEquals("Yes, see [the run](argus://teammates/t-other) for why.", ToolCallSummary.withoutConversationLink(answer))
  }

  @Test fun onlyAHandOffThatReachedItsTeammateHasAConversation() {
    val refused = toolCall("t", ToolCallSummary.ASK_TEAMMATE, resultBlocks = listOf(RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", "Teammates are off."))), isError = true)
    assertNull(ToolCallSummary.teammateConversation(refused))
    val link = RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", "[x](argus://teammates/t/threads/th)"))
    assertNull(ToolCallSummary.teammateConversation(toolCall("r", "Read", resultBlocks = listOf(link))))
  }
}
