package dev.houwert.argus.core.git

/** One path in `git status --short`: its index half ([x]) and working-tree half ([y]). */
data class StatusEntry(val path: String, val x: Char, val y: Char, val origPath: String? = null) {
  val isUntracked: Boolean get() = x == '?' && y == '?'
  val isConflicted: Boolean get() = "$x$y" in CONFLICT_CODES
  val isStaged: Boolean get() = !isUntracked && !isConflicted && x != ' '
  val isUnstaged: Boolean get() = isUntracked || (!isConflicted && y != ' ')

  /** The letter a row shows for one half: `M`, `A`, `D`, `R`, `U`. */
  fun badge(staged: Boolean): String = when {
    isConflicted -> "U"
    isUntracked -> "?"
    staged -> x.toString()
    else -> y.toString()
  }

  private companion object {
    val CONFLICT_CODES = setOf("DD", "AU", "UD", "UA", "DU", "AA", "UU")
  }
}

/** The working copy split the way the Changes list shows it. */
data class WorkingCopy(val staged: List<StatusEntry>, val unstaged: List<StatusEntry>, val conflicted: List<StatusEntry>) {
  val isClean: Boolean get() = staged.isEmpty() && unstaged.isEmpty() && conflicted.isEmpty()

  companion object {
    val Empty = WorkingCopy(emptyList(), emptyList(), emptyList())

    fun of(entries: List<StatusEntry>) = WorkingCopy(
      staged = entries.filter { it.isStaged },
      unstaged = entries.filter { it.isUnstaged },
      conflicted = entries.filter { it.isConflicted },
    )
  }
}

object WorkingCopyStatus {
  /** Parses `git status --short`: `XY path`, `XY old -> new`, paths quoted when git escapes them. */
  fun parse(raw: String): List<StatusEntry> = raw.lineSequence().mapNotNull { line ->
    if (line.length < 4) return@mapNotNull null
    val x = line[0]
    val y = line[1]
    val rest = line.substring(3)
    val arrow = arrowIndex(rest)
    if (arrow >= 0) {
      StatusEntry(unquote(rest.substring(arrow + 4)), x, y, unquote(rest.substring(0, arrow)))
    } else {
      StatusEntry(unquote(rest), x, y)
    }
  }.toList()

  /** ` -> ` outside quotes, so a quoted path containing it stays whole. */
  private fun arrowIndex(rest: String): Int {
    var quoted = false
    var i = 0
    while (i < rest.length) {
      val c = rest[i]
      if (c == '\\' && quoted) i++
      else if (c == '"') quoted = !quoted
      else if (!quoted && rest.startsWith(" -> ", i)) return i
      i++
    }
    return -1
  }

  internal fun unquote(raw: String): String {
    if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) return raw
    val body = raw.substring(1, raw.length - 1)
    val bytes = java.io.ByteArrayOutputStream()
    var i = 0
    while (i < body.length) {
      val c = body[i]
      if (c != '\\' || i + 1 >= body.length) {
        bytes.write(c.toString().toByteArray())
        i++
        continue
      }
      val next = body[i + 1]
      if (next in '0'..'7' && i + 4 <= body.length) {
        bytes.write(body.substring(i + 1, i + 4).toInt(8))
        i += 4
        continue
      }
      bytes.write(
        when (next) {
          'n' -> '\n'.code
          't' -> '\t'.code
          else -> next.code
        },
      )
      i += 2
    }
    return bytes.toString(Charsets.UTF_8)
  }
}
