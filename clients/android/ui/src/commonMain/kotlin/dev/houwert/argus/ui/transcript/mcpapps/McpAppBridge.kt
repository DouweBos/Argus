package dev.houwert.argus.ui.transcript.mcpapps

import dev.houwert.argus.kit.json.objectValue
import dev.houwert.argus.kit.json.numberValue
import dev.houwert.argus.kit.json.stringValue
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * The host half of the MCP Apps protocol for one display-only view: the answers to what it posts.
 * Calls back into tools are refused.
 */
class McpAppBridge {
  sealed interface Output {
    /** A JSON-RPC message for the view. */
    data class Send(val json: String) : Output
    data class Resize(val height: Double) : Output
  }

  data class Context(val dark: Boolean, val platform: String, val hostVersion: String)

  var initialized = false
    private set
  private var sentInput = false
  private var sentResult = false

  /** Answers one message the view posted. */
  fun receive(raw: String, call: RemoteToolCall, context: Context): List<Output> {
    val message = runCatching { Json.parseToJsonElement(raw) }.getOrNull() as? JsonObject ?: return emptyList()
    val method = message["method"].stringValue ?: return emptyList()
    val id = message["id"]
    if (id != null && id != JsonNull) return listOf(Output.Send(response(id, method, message["params"], context)))
    return when (method) {
      "ui/notifications/initialized" -> {
        initialized = true
        update(call)
      }
      "ui/notifications/size-changed" -> message["params"]?.get("height")?.numberValue?.let { listOf(Output.Resize(it)) } ?: emptyList()
      else -> emptyList()
    }
  }

  /** What the view hasn't been told yet: the call's input, then its result once it has one. */
  fun update(call: RemoteToolCall): List<Output> {
    if (!initialized) return emptyList()
    val out = mutableListOf<Output>()
    if (!sentInput) {
      sentInput = true
      out += Output.Send(notification("ui/notifications/tool-input", mapOf("arguments" to JsonObject(call.input))))
    }
    if (!sentResult && (call.status == RemoteToolCallStatus.done || call.status == RemoteToolCallStatus.error)) {
      sentResult = true
      out += Output.Send(notification("ui/notifications/tool-result", toolResult(call)))
    }
    return out
  }

  companion object {
    const val FALLBACK_PROTOCOL_VERSION = "2026-01-26"
    const val REFUSAL = "Argus shows this app read-only"

    private operator fun JsonElement.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)

    internal fun response(id: JsonElement, method: String, params: JsonElement?, context: Context): String = when (method) {
      "ui/initialize" -> {
        val version = params?.get("protocolVersion").stringValue ?: FALLBACK_PROTOCOL_VERSION
        encode(
          "jsonrpc" to JsonPrimitive("2.0"),
          "id" to id,
          "result" to JsonObject(
            mapOf(
              "protocolVersion" to JsonPrimitive(version),
              "hostInfo" to JsonObject(mapOf("name" to JsonPrimitive("Argus"), "version" to JsonPrimitive(context.hostVersion))),
              "hostCapabilities" to JsonObject(emptyMap()),
              "hostContext" to JsonObject(
                mapOf(
                  "theme" to JsonPrimitive(if (context.dark) "dark" else "light"),
                  "displayMode" to JsonPrimitive("inline"),
                  "availableDisplayModes" to JsonArray(listOf(JsonPrimitive("inline"))),
                  "platform" to JsonPrimitive(context.platform),
                ),
              ),
            ),
          ),
        )
      }
      "ping" -> encode("jsonrpc" to JsonPrimitive("2.0"), "id" to id, "result" to JsonObject(emptyMap()))
      else -> encode(
        "jsonrpc" to JsonPrimitive("2.0"),
        "id" to id,
        "error" to JsonObject(mapOf("code" to JsonPrimitive(-32601), "message" to JsonPrimitive(REFUSAL))),
      )
    }

    internal fun notification(method: String, params: Map<String, JsonElement>): String =
      encode("jsonrpc" to JsonPrimitive("2.0"), "method" to JsonPrimitive(method), "params" to JsonObject(params))

    /** The call's result as a `CallToolResult`; a lone JSON object also goes in as `structuredContent`. */
    internal fun toolResult(call: RemoteToolCall): Map<String, JsonElement> {
      val texts = call.resultBlocks.filterIsInstance<RemoteToolResultBlock.Text>().map { it.value.text }
      val result = linkedMapOf<String, JsonElement>(
        "content" to JsonArray(texts.map { JsonObject(mapOf("type" to JsonPrimitive("text"), "text" to JsonPrimitive(it))) }),
      )
      if (texts.size == 1) {
        val parsed = runCatching { Json.parseToJsonElement(texts[0]) }.getOrNull()
        if (parsed.objectValue != null) result["structuredContent"] = parsed!!
      }
      if (call.isError == true || call.status == RemoteToolCallStatus.error) result["isError"] = JsonPrimitive(true)
      return result
    }

    private fun encode(vararg entries: Pair<String, JsonElement>): String = JsonObject(mapOf(*entries)).toString()
  }
}
