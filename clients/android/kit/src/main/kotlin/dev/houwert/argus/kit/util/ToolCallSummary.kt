package dev.houwert.argus.kit.util

import dev.houwert.argus.kit.json.stringValue
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallChild
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import kotlinx.serialization.json.JsonElement

/** One-line summaries for a collapsed tool call, ported from `toolCall.ts`. */
object ToolCallSummary {
  /** Tools whose summary is a path; the UI head-truncates them, since the filename is what to keep. */
  val pathTools: Set<String> = setOf("Read", "Edit", "MultiEdit", "Write", "LS")

  fun isPathTool(name: String): Boolean = name in pathTools

  fun summary(name: String, input: Map<String, JsonElement>): String {
    if (SecretRequest.isTool(name)) return input["label"].stringValue ?: ""
    return when (name) {
      "Read", "Edit", "MultiEdit", "Write" -> input["file_path"].stringValue ?: input["path"].stringValue ?: ""
      "LS" -> input["path"].stringValue ?: "."
      "Bash" -> clip(input["command"].stringValue ?: "", 60)
      "Glob", "Grep" -> input["pattern"].stringValue ?: ""
      "Task", "WebSearch" -> clip(input["description"].stringValue ?: input["query"].stringValue ?: "", 60)
      "WebFetch" -> clip(input["url"].stringValue ?: "", 60)
      "Artifact" -> {
        val action = input["action"].stringValue ?: "publish"
        val target = input["file_path"].stringValue ?: input["url"].stringValue ?: ""
        if (target.isEmpty()) action else "$action ${clip(target, 60)}"
      }
      "Agent" -> {
        val type = input["subagent_type"].stringValue ?: "agent"
        val description = input["description"].stringValue ?: ""
        if (description.isEmpty()) type else "$type: ${clip(description, 80)}"
      }
      ASK_TEAMMATE -> clip(input["message"].stringValue ?: "", 80)
      else -> ""
    }
  }

  /** Asking a teammate (spec/composites/teammate-mentions.md). */
  const val ASK_TEAMMATE = "mcp__argus__ask_teammate"

  /** A call's row label: [label] by name, and a hand-off by the teammate it asked. */
  fun label(call: RemoteToolCall): String {
    if (call.name != ASK_TEAMMATE) return label(call.name, call.input)
    val handle = call.input["handle"].stringValue.orEmpty().trim('@', ' ')
    // Waiting on a permission prompt is still asking: only an answer, or a failure, ends it.
    return if (call.status == RemoteToolCallStatus.done || call.status == RemoteToolCallStatus.error) "Asked @$handle" else "Asking @$handle…"
  }

  private val conversationLink = Regex("""\]\((argus://teammates/[^)\s]+)\)""")

  /**
   * The conversation a hand-off happened in, as an `argus://teammates/…` link: the host ends the
   * answer with it. Null for any other call, and for a hand-off that never reached the teammate.
   */
  fun teammateConversation(call: RemoteToolCall): String? {
    if (call.name != ASK_TEAMMATE) return null
    val text = call.resultBlocks.filterIsInstance<RemoteToolResultBlock.Text>().joinToString("\n") { it.value.text }
    return conversationLink.findAll(text).lastOrNull()?.groupValues?.get(1)
  }

  private val trailingConversationLink = Regex("""\s*\[[^\]\n]*]\(argus://teammates/[^)\s]+\)\s*$""")

  /** A hand-off's answer without the link line the host ends it with, which the card shows as a button. */
  fun withoutConversationLink(text: String): String = trailingConversationLink.replace(text, "")

  /** Agent and Task calls run a subagent whose own calls nest under them. */
  fun isSubagent(name: String): Boolean = name == "Agent" || name == "Task"

  /** What a call is called in a row: an Agent call goes by its subagent type. */
  fun label(name: String, input: Map<String, JsonElement>): String {
    if (SecretRequest.isTool(name)) return "Secret request"
    if (name != "Agent") return name
    return input["subagent_type"].stringValue.orEmpty().ifEmpty { "Agent" }
  }

  data class SubagentPreview(val calls: List<RemoteToolCall>, val earlier: Int)

  /** A subagent's newest calls for its collapsed preview, and how many came before them. */
  fun subagentPreview(call: RemoteToolCall, limit: Int = 5): SubagentPreview {
    val calls = call.children.orEmpty().mapNotNull { (it as? RemoteToolCallChild.ToolUse)?.value?.toolCall }
    val shown = calls.takeLast(limit)
    return SubagentPreview(shown, calls.size - shown.size)
  }
}
