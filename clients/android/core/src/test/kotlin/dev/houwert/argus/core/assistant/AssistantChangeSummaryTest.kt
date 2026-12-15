package dev.houwert.argus.core.assistant

import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AssistantChangeSummaryTest {
  private fun call(name: String, result: String, isError: Boolean? = null) = RemoteToolCall(
    id = "t1", name = name, input = emptyMap(), isError = isError, status = RemoteToolCallStatus.done,
    resultBlocks = listOf(RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", result))),
  )

  @Test fun readsAnOldShapeSettingsResult() {
    val change = AssistantChangeSummary.parse(
      """{"change_id":"c1","scope":"app","deltas":[{"key":"theme","before":"dark","after":"light"},{"key":"notify_finished","after":false}]}""",
    )!!
    assertEquals("c1", change.id)
    assertEquals("setting", change.kind)
    assertEquals("update", change.action)
    assertTrue(change.undoable)
    assertNull(change.subject)
    assertEquals("Settings", change.title)
    assertEquals(
      listOf(
        AssistantChangeSummary.Row("theme", "Theme", "Dark", "Light"),
        AssistantChangeSummary.Row("notify_finished", "Notify finished", "Default", "Off"),
      ),
      change.rows,
    )
  }

  @Test fun readsATeammatesSelfChangeLine() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__follow",
        """{"change_id":"c9","kind":"teammate","action":"follow","subject":"Feedback Watcher","undoable":true,
          |"deltas":[{"key":"following","after":"#checkout-feedback"}],"line":"Now following #checkout-feedback until 29 Dec"}""".trimMargin(),
      ),
    )!!
    assertEquals("Now following #checkout-feedback until 29 Dec", change.line)
    assertEquals("Following", change.title)
    assertTrue(change.undoable)
    // Without a line it stays a full card.
    assertNull(AssistantChangeSummary.parse("""{"change_id":"c1","kind":"teammate","action":"update","deltas":[]}""")!!.line)
    assertNull(AssistantChangeSummary.parse("""{"change_id":"c1","kind":"teammate","action":"unfollow","line":" ","deltas":[]}""")!!.line)
  }

  @Test fun readsAnAutomationChange() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__create_automation",
        """{"change_id":"c2","kind":"automation","action":"create","subject":"Nightly triage","scope":null,"repo_root":null,
          |"undoable":true,"deltas":[{"key":"schedule","after":"Every day at 09:00"},{"key":"enabled","before":false,"after":true}]}""".trimMargin(),
      ),
    )!!
    assertEquals("Created automation", change.title)
    assertEquals("Nightly triage", change.subject)
    assertNull(change.scope)
    assertEquals(
      listOf(
        AssistantChangeSummary.Row("schedule", "Schedule", null, "Every day at 09:00"),
        AssistantChangeSummary.Row("enabled", "Enabled", "Off", "On"),
      ),
      change.rows,
    )
  }

  @Test fun readsATeammateChange() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__add_teammate_job",
        """{"change_id":"c3","kind":"teammate","action":"add_job","subject":"Release captain","undoable":true,
          |"deltas":[{"key":"jobs","after":"Weekly changelog"}]}""".trimMargin(),
      ),
    )!!
    assertEquals("Added a job", change.title)
    assertEquals("Release captain", change.subject)
    assertEquals(listOf(AssistantChangeSummary.Row("jobs", "Jobs", null, "Weekly changelog")), change.rows)
  }

  @Test fun aRunCannotBeUndone() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__run_automation",
        """{"change_id":"c4","kind":"automation","action":"run","subject":"Nightly triage","undoable":false,"deltas":[]}""",
      ),
    )!!
    assertEquals("Started a run", change.title)
    assertFalse(change.undoable)
    assertTrue(change.rows.isEmpty())
  }

  @Test fun aConfirmationPromptIsNoChange() {
    assertNull(
      AssistantChangeSummary.from(
        call("mcp__argus__delete_automation", "This deletes \"Nightly triage\". Ask the user to confirm, then call again with confirm: true."),
      ),
    )
    assertNull(AssistantChangeSummary.from(call("mcp__argus__delete_automation", """{"confirm_required":true,"deltas":[]}""")))
  }

  @Test fun onlyArgusToolsThatSucceeded() {
    val result = """{"change_id":"c5","deltas":[]}"""
    assertNull(AssistantChangeSummary.from(call("mcp__other__update_settings", result)))
    assertNull(AssistantChangeSummary.from(call("mcp__argus__update_settings", result, isError = true)))
  }

  @Test fun showsValuesAsWords() {
    assertEquals("14", AssistantChangeSummary.value(JsonPrimitive(14)))
    assertEquals("14", AssistantChangeSummary.value(JsonPrimitive(14.0)))
    assertEquals("1.5", AssistantChangeSummary.value(JsonPrimitive(1.5)))
    assertEquals("On", AssistantChangeSummary.value(JsonPrimitive(true)))
    assertEquals("Default", AssistantChangeSummary.value(JsonNull))
    assertEquals("Empty", AssistantChangeSummary.value(JsonPrimitive("")))
    assertEquals("dbos/", AssistantChangeSummary.value(JsonPrimitive("dbos/")))
    assertEquals("Default app", AssistantChangeSummary.value(JsonPrimitive("default_app")))
    assertEquals("2 items", AssistantChangeSummary.value(JsonArray(listOf(JsonPrimitive("a"), JsonPrimitive("b")))))
    assertEquals("Custom", AssistantChangeSummary.value(JsonObject(emptyMap())))
    assertEquals("Display size", AssistantChangeSummary.label("ui_scale"))
  }

  @Test fun ignoresAnythingElse() {
    assertNull(AssistantChangeSummary.parse("Unknown app setting: nope."))
  }
}
