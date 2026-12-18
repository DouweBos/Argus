package dev.houwert.argus.core.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteMessageTeammate

/**
 * `@handle` in a message a person typed: a teammate's handle there becomes a link to its page
 * instead of a file mention. Same rule as the host's: a whole handle, starting a word, with no `/`
 * or `.` going on after it. See spec/composites/teammate-mentions.md.
 */
object TeammateMentions {
  /** What a link needs: the teammate's id and the name its pill shows. */
  data class Target(val id: String, val name: String)

  private val pattern = Regex("""(?<![^\s(\[{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])""")

  /** An inline code span, `` `…` `` on one line. */
  private val codeSpan = Regex("`[^`\n]*`")

  /** Each known `@handle` in [text], as (range of `@handle`, teammate), in order. */
  fun matches(text: String, teammates: Map<String, Target>): List<Pair<IntRange, Target>> {
    if (teammates.isEmpty() || '@' !in text) return emptyList()
    return pattern.findAll(text).mapNotNull { match -> teammates[match.groupValues[1]]?.let { match.range to it } }.toList()
  }

  /** [text] with each known `@handle` made a markdown link to its teammate, labelled with its name. */
  fun linked(text: String, teammates: Map<String, Target>): String {
    // Markdown shows a link's source inside an inline code span, so a handle there stays as typed.
    val code = codeSpan.findAll(text).map { it.range }.toList()
    val found = matches(text, teammates).filterNot { (range, _) -> code.any { it.first <= range.last && range.first <= it.last } }
    if (found.isEmpty()) return text
    val out = StringBuilder(text)
    for ((range, target) in found.asReversed()) {
      val label = target.name.replace("[", "").replace("]", "")
      out.replace(range.first, range.last + 1, "[$label](${url(target)})")
    }
    return out.toString()
  }

  /** Text with its teammates linked, and the handles that must stay plain text (never a file link). */
  data class Linked(val text: String, val plain: Set<String>)

  /**
   * A sent message's text, linked from the teammates it [recorded] naming when it was sent: each
   * recorded handle links to that teammate by id, labelled with its current name, and stays plain
   * `@handle` text once that teammate is gone. Handles it didn't record, and messages that recorded
   * nothing (older ones), go by the live [teammates] by handle.
   */
  fun linked(text: String, recorded: List<RemoteMessageTeammate>?, teammates: Map<String, Target>): Linked {
    if (recorded.isNullOrEmpty()) return Linked(linked(text, teammates), emptySet())
    val byId = teammates.values.associateBy { it.id }
    val targets = HashMap(teammates)
    val plain = mutableSetOf<String>()
    for (mention in recorded) {
      val target = byId[mention.teammateId]
      if (target != null) targets[mention.handle] = target
      else { targets.remove(mention.handle); plain += mention.handle }
    }
    return Linked(linked(text, targets), plain)
  }

  fun url(target: Target): String = "argus://teammates/${target.id}"
}
