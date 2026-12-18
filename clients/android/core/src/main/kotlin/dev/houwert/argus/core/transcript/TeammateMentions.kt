package dev.houwert.argus.core.transcript

/**
 * `@handle` in a message a person typed: a teammate's handle there becomes a link to its page
 * instead of a file mention. Same rule as the host's: a whole handle, starting a word, with no `/`
 * or `.` going on after it. See spec/composites/teammate-mentions.md.
 */
object TeammateMentions {
  /** What a link needs: the teammate's id and the name its pill shows. */
  data class Target(val id: String, val name: String)

  private val pattern = Regex("""(?<![^\s(\[{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])""")

  /** Each known `@handle` in [text], as (range of `@handle`, teammate), in order. */
  fun matches(text: String, teammates: Map<String, Target>): List<Pair<IntRange, Target>> {
    if (teammates.isEmpty() || '@' !in text) return emptyList()
    return pattern.findAll(text).mapNotNull { match -> teammates[match.groupValues[1]]?.let { match.range to it } }.toList()
  }

  /** [text] with each known `@handle` made a markdown link to its teammate, labelled with its name. */
  fun linked(text: String, teammates: Map<String, Target>): String {
    val found = matches(text, teammates)
    if (found.isEmpty()) return text
    val out = StringBuilder(text)
    for ((range, target) in found.asReversed()) {
      val label = target.name.replace("[", "").replace("]", "")
      out.replace(range.first, range.last + 1, "[$label](${url(target)})")
    }
    return out.toString()
  }

  fun url(target: Target): String = "argus://teammates/${target.id}"
}
