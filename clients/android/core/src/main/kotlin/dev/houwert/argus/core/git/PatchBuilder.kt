package dev.houwert.argus.core.git

import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.kit.util.DiffHunk
import dev.houwert.argus.kit.util.DiffLine
import dev.houwert.argus.kit.util.DiffLineKind

/**
 * Patches for `git apply`, cut from a parsed diff: one hunk, or only some of its lines.
 *
 * [Direction.Forward] is applied as-is (staging from the unstaged diff); [Direction.Reverse] is applied
 * with `--reverse` (unstaging from the staged diff, discarding from either). Lines left out are
 * rewritten so the patch still matches the side git applies it against.
 */
object PatchBuilder {
  enum class Direction { Forward, Reverse }

  fun hunk(file: DiffFile, hunk: DiffHunk): String = header(file) + hunk.header + "\n" + body(hunk.lines)

  /** [hunk] restricted to the changed lines whose ids are in [selected]; null when none of them are. */
  fun lines(file: DiffFile, hunk: DiffHunk, selected: Set<Int>, direction: Direction): String? {
    if (hunk.lines.none { it.isChange && it.id in selected }) return null
    val kept = ArrayList<DiffLine>()
    var droppedPrevious = false
    for (line in hunk.lines) {
      val out = when {
        line.kind == DiffLineKind.NO_NEWLINE -> line.takeUnless { droppedPrevious }
        !line.isChange || line.id in selected -> line
        // Forward: a skipped addition never happens and a skipped removal stays. Reverse is the mirror.
        line.kind == DiffLineKind.ADD -> if (direction == Direction.Forward) null else line.copy(kind = DiffLineKind.CONTEXT)
        else -> if (direction == Direction.Forward) line.copy(kind = DiffLineKind.CONTEXT) else null
      }
      if (line.kind != DiffLineKind.NO_NEWLINE) droppedPrevious = out == null
      if (out != null) kept += out
    }
    val range = HunkHeader.parse(hunk.header) ?: return null
    val oldCount = kept.count { it.kind == DiffLineKind.CONTEXT || it.kind == DiffLineKind.REMOVE }
    val newCount = kept.count { it.kind == DiffLineKind.CONTEXT || it.kind == DiffLineKind.ADD }
    val header = "@@ -${range.oldStart},$oldCount +${range.newStart},$newCount @@${range.section}"
    return header(file) + header + "\n" + body(kept)
  }

  private val DiffLine.isChange get() = kind == DiffLineKind.ADD || kind == DiffLineKind.REMOVE

  private fun header(file: DiffFile): String {
    val old = file.oldPath.ifEmpty { file.newPath }
    val new = file.newPath.ifEmpty { file.oldPath }
    return buildString {
      append("diff --git a/$old b/$new\n")
      append(if (file.oldPath.isEmpty()) "--- /dev/null\n" else "--- a/${file.oldPath}\n")
      append(if (file.newPath.isEmpty()) "+++ /dev/null\n" else "+++ b/${file.newPath}\n")
    }
  }

  private fun body(lines: List<DiffLine>): String = buildString {
    for (line in lines) {
      when (line.kind) {
        DiffLineKind.ADD -> append('+').append(line.text)
        DiffLineKind.REMOVE -> append('-').append(line.text)
        DiffLineKind.CONTEXT -> append(' ').append(line.text)
        DiffLineKind.NO_NEWLINE -> append("\\ ").append(line.text)
      }
      append('\n')
    }
  }
}

/** `@@ -a,b +c,d @@ section`: starts, counts and the trailing function context. */
data class HunkHeader(val oldStart: Int, val oldCount: Int, val newStart: Int, val newCount: Int, val section: String) {
  companion object {
    private val pattern = Regex("""^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$""")

    fun parse(header: String): HunkHeader? {
      val match = pattern.find(header) ?: return null
      val (a, b, c, d, section) = match.destructured
      return HunkHeader(a.toInt(), b.ifEmpty { "1" }.toInt(), c.toInt(), d.ifEmpty { "1" }.toInt(), section)
    }
  }
}
