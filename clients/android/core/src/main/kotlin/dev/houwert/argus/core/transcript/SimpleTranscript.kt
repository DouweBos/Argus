package dev.houwert.argus.core.transcript

import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallChild
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.util.ToolGroups
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A chat for people who don't read code: each turn's tool calls become one friendly line
 * ("Updated your app · Tried it on the iPhone"), the last image the agent looked at, and any
 * decision in plain words. The Kotlin twin of client-core's `simpleTranscript.ts`, with the same tests.
 */
object SimpleTranscript {
  sealed interface Step {
    data object Update : Step
    data object Install : Step
    /** [platform] is "ios", "android" or null when the command doesn't say. */
    data class Try(val platform: String?) : Step
  }

  sealed interface Item {
    val id: String

    /** A user message, or an agent's words with its tool calls stripped. */
    data class Message(val message: RemoteMessage) : Item {
      override val id: String get() = message.id
    }

    /** The turn's work as one line: what it's doing now, or up to two phrases once done. */
    data class Steps(override val id: String, val working: Boolean, val labels: List<String>) : Item

    /** The last image the agent looked at in the turn, usually its own screenshot of the result. */
    data class Image(val ref: ChatImageRef) : Item {
      val imageId: String get() = ref.imageId
      override val id: String get() = "image-$imageId"
    }

    /** A call waiting on the user; [action] says what it would do, in plain words. */
    data class Decision(val message: RemoteMessage, val call: RemoteToolCall, val action: String) : Item {
      override val id: String get() = "decision-${call.id}"
    }
  }

  private val install =
    Regex("""\b(?:npx\s+expo\s+install|(?:npm|pnpm|yarn|bun)\s+(?:add|install|i)\s+\S|pod\s+install)""")
  private val device = Regex("""\b(?:conductor|simctl|adb|maestro)\b""")
  private val android = Regex("""\badb\b|emulator-\d+|android""", RegexOption.IGNORE_CASE)
  private val ios = Regex(
    """\bsimctl\b|\bios\b|iphone|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}""",
    RegexOption.IGNORE_CASE,
  )

  /** What a call did, in the user's terms; null for what they needn't hear about (reads, searches, checks). */
  fun step(call: RemoteToolCall): Step? {
    when (call.name) {
      "Edit", "MultiEdit", "Write", "NotebookEdit" -> return Step.Update
    }
    val command = if (call.name == "Bash") (call.input["command"] as? JsonPrimitive)?.takeIf { it.isString }?.content else null
    if (command != null && install.containsMatchIn(command)) return Step.Install
    val target = when {
      call.name.lowercase().contains("conductor") -> JsonObject(call.input).toString()
      command != null && device.containsMatchIn(command) -> command
      else -> return null
    }
    return Step.Try(
      when {
        android.containsMatchIn(target) -> "android"
        ios.containsMatchIn(target) -> "ios"
        else -> null
      },
    )
  }

  private fun steps(calls: List<RemoteToolCall>): List<Step> = calls.flatMap { call ->
    val children = call.children.orEmpty().mapNotNull { (it as? RemoteToolCallChild.ToolUse)?.value?.toolCall }
    listOfNotNull(step(call)) + steps(children)
  }

  /** [calls] and everything sub-agents ran under them, depth-first. */
  private fun flattened(calls: List<RemoteToolCall>): List<RemoteToolCall> = calls.flatMap { call ->
    listOf(call) + flattened(call.children.orEmpty().mapNotNull { (it as? RemoteToolCallChild.ToolUse)?.value?.toolCall })
  }

  /** The call itself waits on the user; its sub-agents' calls are checked on their own. */
  fun isAwaitingDecision(call: RemoteToolCall): Boolean =
    call.status == RemoteToolCallStatus.pending || call.pendingPermission == true

  private fun where(platforms: Set<String>): String = when {
    "ios" in platforms && "android" in platforms -> "on the iPhone and Android"
    "android" in platforms -> "on Android"
    "ios" in platforms -> "on the iPhone"
    else -> "on the phone"
  }

  /** "Updated your app", "Tried it on the iPhone": at most two, nothing for a turn that only looked around. */
  fun doneLabels(done: List<Step>): List<String> {
    val labels = mutableListOf<String>()
    if (done.any { it is Step.Install }) {
      labels += "Added a new building block"
    } else if (done.any { it is Step.Update }) {
      labels += "Updated your app"
    }
    val tried = done.filterIsInstance<Step.Try>()
    if (tried.isNotEmpty()) labels += "Tried it ${where(tried.mapNotNull { it.platform }.toSet())}"
    return labels
  }

  /** What the agent is at right now, from its latest step. */
  fun workingLabel(latest: Step?): String = when (latest) {
    Step.Update -> "Updating your app"
    Step.Install -> "Adding a new building block"
    is Step.Try -> "Trying it ${where(setOfNotNull(latest.platform))}"
    null -> "Working on your app"
  }

  /** What a waiting call would do, to ask for it in plain words. */
  fun decisionAction(call: RemoteToolCall): String = when (step(call)) {
    Step.Update -> "change your app"
    Step.Install -> "add a new building block"
    is Step.Try -> "try your app on the phone"
    null -> "take the next step"
  }

  private fun lastImage(calls: List<RemoteToolCall>): ChatImageRef? {
    var found: ChatImageRef? = null
    for (call in calls) {
      if (call.name != "Read") continue
      for (block in call.resultBlocks) if (block is RemoteToolResultBlock.Image) found = ChatImageRef.of(block.value)
    }
    return found
  }

  private fun RemoteMessage.hasText() = textBlocks.any { it.isNotBlank() }

  private fun said(message: RemoteMessage): List<Item> =
    if (message.hasText() || !message.images.isNullOrEmpty()) {
      listOf(Item.Message(if (message.toolCalls.isEmpty()) message else message.copy(toolCalls = emptyList())))
    } else {
      emptyList()
    }

  private fun turn(turn: List<RemoteMessage>, working: Boolean, pending: (RemoteToolCall) -> Boolean): List<Item> {
    val first = turn.indexOfFirst { it.toolCalls.isNotEmpty() }
    if (first < 0) {
      val items = turn.flatMap(::said)
      return if (working) {
        items + Item.Steps("steps-${turn.firstOrNull()?.id ?: "new"}", true, listOf(workingLabel(null)))
      } else {
        items
      }
    }
    val last = turn.indexOfLast { it.toolCalls.isNotEmpty() }
    val head = turn.subList(0, first)
    val work = turn.subList(first, last + 1)
    val calls = work.flatMap { it.toolCalls }
    val done = steps(calls)
    // What it says between calls are its updates to the user: all of them show, with the work line after.
    val updates = work.flatMap(::said)
    val labels = if (working) listOf(workingLabel(done.lastOrNull())) else doneLabels(done)
    val image = lastImage(calls)
    return buildList {
      head.flatMapTo(this, ::said)
      addAll(updates)
      if (labels.isNotEmpty()) add(Item.Steps("steps-${work[0].id}", working, labels))
      for (message in work) {
        // Sub-agents' calls too, so a decision answers the nested call rather than its parent.
        for (call in flattened(message.toolCalls)) if (pending(call)) add(Item.Decision(message, call, decisionAction(call)))
      }
      if (image != null) add(Item.Image(image))
      turn.subList(last + 1, turn.size).flatMapTo(this, ::said)
    }
  }

  /**
   * The chat as a non-developer reads it. [agentRunning] makes the newest turn's line say what's
   * happening; [pending] says which calls wait on the user.
   */
  fun items(
    messages: List<RemoteMessage>,
    agentRunning: Boolean,
    pending: (RemoteToolCall) -> Boolean = ::isAwaitingDecision,
  ): List<Item> {
    val items = mutableListOf<Item>()
    val current = mutableListOf<RemoteMessage>()
    fun flush(latest: Boolean) {
      if (current.isNotEmpty() || (latest && agentRunning)) items += turn(current.toList(), latest && agentRunning, pending)
      current.clear()
    }
    for (message in messages) {
      if (!ToolGroups.hasVisibleContent(message)) continue
      if (message.role == RemoteMessageRole.assistant) {
        current += message
      } else {
        flush(false)
        items += Item.Message(message)
      }
    }
    flush(true)
    return items
  }
}
