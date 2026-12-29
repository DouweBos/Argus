package dev.houwert.argus.core.assistant

import dev.houwert.argus.kit.protocol.generated.AssistantChange
import dev.houwert.argus.kit.protocol.generated.AssistantChangeAction
import dev.houwert.argus.kit.protocol.generated.AssistantChangeCatchUp
import dev.houwert.argus.kit.protocol.generated.AssistantChangeKind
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

  @Test fun catchUpIsOfferedUntilItsRunStarts() {
    val change = AssistantChangeSummary.parse(
      """{"change_id":"c9","kind":"teammate","action":"follow","undoable":true,"deltas":[],
        |"line":"Now following #feedback until 29 Dec","catch_up":{"automation_id":"a1","follow_ids":["f1","f2"],"run_id":null}}""".trimMargin(),
    )!!
    assertEquals(AssistantChangeSummary.CatchUp("a1", listOf("f1", "f2"), null), change.catchUp)
    fun live(runId: String?, undone: Boolean = false) = AssistantChange(
      "c9", AssistantChangeKind("teammate"), AssistantChangeAction.follow, deltas = emptyList(),
      catchUp = AssistantChangeCatchUp("a1", listOf("f1", "f2"), runId), undoable = true, undone = undone, at = 0.0,
    )
    // The host has to know the change to start its run.
    assertNull(change.catchUpState(null))
    assertEquals(AssistantChangeSummary.CatchUpState.Offered, change.catchUpState(live(null)))
    // The host's copy carries the run once it starts.
    assertEquals(AssistantChangeSummary.CatchUpState.Started("a1", "r1"), change.catchUpState(live("r1")))
    assertNull(change.catchUpState(live(null, undone = true)))
    // A teammate's own catch-up arrives with its run, a link even after a restart.
    val started = AssistantChangeSummary.parse(
      """{"change_id":"c10","kind":"teammate","action":"run","undoable":false,"deltas":[],
        |"line":"Catching up on #feedback","catch_up":{"automation_id":"a1","follow_ids":["f1"],"run_id":"r2"}}""".trimMargin(),
    )!!
    assertEquals(AssistantChangeSummary.CatchUpState.Started("a1", "r2"), started.catchUpState(null))
    // A follow without one offers nothing.
    assertNull(AssistantChangeSummary.parse("""{"change_id":"c1","kind":"teammate","action":"follow","deltas":[]}""")!!.catchUpState(null))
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

  @Test fun readsABlueprintChange() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__revise_blueprint",
        """{"change_id":"b1","kind":"blueprint","action":"update","subject":"Mac app","undoable":true,
          |"deltas":[{"key":"instructions","after":"Rewritten"}]}""".trimMargin(),
      ),
    )!!
    assertEquals("Edited blueprint", change.title)
    assertEquals("Mac app", change.subject)
    assertEquals(listOf(AssistantChangeSummary.Row("instructions", "Instructions", null, "Rewritten")), change.rows)
  }

  @Test fun readsAWidgetChange() {
    val change = AssistantChangeSummary.from(
      call(
        "mcp__argus__create_widget",
        """{"change_id":"w1","kind":"widget","action":"create","subject":"PRs to review","undoable":true,
          |"deltas":[{"key":"source","after":"gh pr list (in argus)"},{"key":"refresh","after":"Every 15 min"}],
          |"widget_id":"wid","status":"needs_approval"}""".trimMargin(),
      ),
    )!!
    assertEquals("Created widget", change.title)
    assertEquals("PRs to review", change.subject)
    assertEquals(listOf("Source", "Refresh"), change.rows.map { it.label })
    assertEquals("Approved command", change.copy(action = "approve").title)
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
