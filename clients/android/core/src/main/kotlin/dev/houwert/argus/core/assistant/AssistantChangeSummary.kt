package dev.houwert.argus.core.assistant

import dev.houwert.argus.kit.protocol.generated.AssistantChange
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.util.ToolGroups
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * What an assistant change tool (settings, automations, teammates, blueprints, widgets) changed, read from its tool
 * result, in the words its card shows: "Theme: Dark → Light".
 */
data class AssistantChangeSummary(
  val id: String,
  val kind: String,
  val action: String,
  val scope: String?,
  val subject: String?,
  val undoable: Boolean,
  val rows: List<Row>,
  /** A teammate's own change in one line ("Now following #checkout-feedback until 29 Dec"), shown in place of the card. */
  val line: String? = null,
  /** A follow's one-off look back: offered until [CatchUp.runId] is set, then a link to that run. */
  val catchUp: CatchUp? = null,
) {
  data class CatchUp(val automationId: String, val followIds: List<String>, val runId: String?)

  /** What the follow line shows for Catch up. */
  sealed interface CatchUpState {
    data object Offered : CatchUpState
    data class Started(val automationId: String, val runId: String) : CatchUpState
  }

  /**
   * Catch up as of [live], the host's copy of this change (its run id is newer than the transcript's).
   * Offered only while the host still knows the change; never once it's undone.
   */
  fun catchUpState(live: AssistantChange?): CatchUpState? {
    if (live?.undone == true) return null
    val current = live?.catchUp?.let { CatchUp(it.automationId, it.followIds, it.runId) } ?: catchUp ?: return null
    current.runId?.let { return CatchUpState.Started(current.automationId, it) }
    return CatchUpState.Offered.takeIf { live != null }
  }

  /** [before] is null for an automation/teammate value that had none, e.g. a new automation's schedule. */
  data class Row(val key: String, val label: String, val before: String?, val after: String)

  val title: String
    get() = when (kind) {
      "automation" -> when (action) {
        "create" -> "Created automation"
        "delete" -> "Deleted automation"
        "enable" -> "Turned on automation"
        "disable" -> "Paused automation"
        "run" -> "Started a run"
        "move" -> "Moved to a teammate"
        "follow" -> "Following"
        "unfollow" -> "Stopped following"
        else -> "Edited automation"
      }
      "teammate" -> when (action) {
        "create" -> "Created teammate"
        "delete" -> "Deleted teammate"
        "enable" -> "Turned on teammate"
        "disable" -> "Paused teammate"
        "add_job" -> "Added a job"
        "remove_job" -> "Removed a job"
        "run" -> "Started a run"
        "follow" -> "Following"
        "unfollow" -> "Stopped following"
        else -> "Edited teammate"
      }
      "blueprint" -> when (action) {
        "create" -> "Created blueprint"
        "delete" -> "Deleted blueprint"
        "run" -> "Started a project"
        else -> "Edited blueprint"
      }
      "widget" -> when (action) {
        "create" -> "Created widget"
        "delete" -> "Deleted widget"
        "approve" -> "Approved command"
        else -> "Edited widget"
      }
      else -> when (scope) {
        "project" -> "Project Settings"
        "user_project" -> "Your Project Preferences"
        "mac" -> "Mac App"
        else -> "Settings"
      }
    }

  companion object {
    /** Null for anything but a finished, successful `mcp__argus__` change tool. */
    fun from(call: RemoteToolCall): AssistantChangeSummary? = ToolGroups.changeResult(call)?.let(::parse)

    fun parse(resultText: String): AssistantChangeSummary? =
      runCatching { Json.parseToJsonElement(resultText).jsonObject }.getOrNull()?.let(::parse)

    // Older hosts send settings results without kind/action/undoable/subject.
    fun parse(result: JsonObject): AssistantChangeSummary? = runCatching {
      val id = result["change_id"]!!.jsonPrimitive.takeIf { it.isString }!!.content
      val kind = result.string("kind") ?: "setting"
      val rows = result["deltas"]!!.jsonArray.map { element ->
        val delta = element.jsonObject
        val key = delta["key"]!!.jsonPrimitive.content
        val before = if (kind != "setting" && "before" !in delta) null else value(delta["before"])
        Row(key, label(key), before, value(delta["after"]))
      }
      AssistantChangeSummary(
        id = id,
        kind = kind,
        action = result.string("action") ?: "update",
        scope = result.string("scope"),
        subject = result.string("subject"),
        undoable = (result["undoable"] as? JsonPrimitive)?.booleanOrNull ?: true,
        rows = rows,
        line = result.string("line")?.takeIf { it.isNotBlank() },
        catchUp = (result["catch_up"] as? JsonObject)?.let(::catchUp),
      )
    }.getOrNull()

    private fun catchUp(json: JsonObject): CatchUp? {
      val automationId = json.string("automation_id") ?: return null
      val followIds = (json["follow_ids"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }.orEmpty()
      return CatchUp(automationId, followIds, json.string("run_id"))
    }

    private fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private val labels = mapOf(
      "ui_scale" to "Display size",
      "llm" to "Model",
      "default_llm" to "Default model",
      "color_theme" to "Colour theme",
      "browser_url" to "Browser URL",
      "mcp_servers" to "MCP servers",
    )

    private val snakeWord = Regex("^[a-z][a-z_]*$")

    /** `editor_font_size` → "Editor font size". */
    fun label(key: String): String = labels[key] ?: key.replace('_', ' ').replaceFirstChar { it.uppercaseChar() }

    /** A value as a person reads it; never raw JSON. */
    fun value(value: JsonElement?): String = when (value) {
      null, JsonNull -> "Default"
      is JsonArray -> if (value.size == 1) "1 item" else "${value.size} items"
      is JsonObject -> "Custom"
      is JsonPrimitive -> when {
        value.isString && value.content.isEmpty() -> "Empty"
        value.isString && snakeWord.matches(value.content) -> label(value.content)
        value.isString -> value.content
        value.booleanOrNull != null -> if (value.booleanOrNull == true) "On" else "Off"
        else -> value.doubleOrNull?.let { n -> if (n == Math.rint(n) && !n.isInfinite()) n.toLong().toString() else n.toString() }
          ?: value.content
      }
    }
  }
}
