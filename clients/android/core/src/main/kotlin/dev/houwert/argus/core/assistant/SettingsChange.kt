package dev.houwert.argus.core.assistant

import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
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
 * What an assistant `update_settings` call changed, read from its tool result,
 * in the words its card shows: "Theme: Dark → Light".
 */
data class SettingsChange(val id: String, val scope: String, val rows: List<Row>) {
  data class Row(val key: String, val label: String, val before: String, val after: String)

  /** Where it lives, as Settings names it. */
  val scopeTitle: String
    get() = when (scope) {
      "project" -> "Project Settings"
      "user_project" -> "Your Project Preferences"
      "mac" -> "Mac App"
      else -> "Settings"
    }

  companion object {
    const val TOOL_NAME = "mcp__argus__update_settings"

    /** Null for anything but a finished, successful `update_settings`. */
    fun from(call: RemoteToolCall): SettingsChange? {
      if (call.name != TOOL_NAME || call.isError == true) return null
      return parse(call.resultBlocks.filterIsInstance<RemoteToolResultBlock.Text>().joinToString("") { it.value.text })
    }

    fun parse(resultText: String): SettingsChange? = runCatching {
      val result = Json.parseToJsonElement(resultText).jsonObject
      val id = result["change_id"]!!.jsonPrimitive.content
      val scope = result["scope"]!!.jsonPrimitive.content
      val rows = result["deltas"]!!.jsonArray.map { element ->
        val delta = element.jsonObject
        val key = delta["key"]!!.jsonPrimitive.content
        Row(key, label(key), value(delta["before"]), value(delta["after"]))
      }
      SettingsChange(id, scope, rows)
    }.getOrNull()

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
