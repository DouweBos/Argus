package dev.houwert.argus.core.git

import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.ConflictBlobs
import dev.houwert.argus.kit.protocol.generated.GitInProgressKind

/** A conflicted file split at git's markers: clean stretches and the conflicts between them. */
data class ConflictFile(val parts: List<Part>) {
  sealed interface Part {
    data class Clean(val lines: List<String>) : Part
    /** One conflict: our side, the merge base when git wrote it (diff3), and theirs. */
    data class Conflict(
      val index: Int,
      val ours: List<String>,
      val theirs: List<String>,
      val base: List<String>? = null,
      val oursLabel: String = "",
      val theirsLabel: String = "",
    ) : Part
  }

  enum class Choice { Ours, Theirs, OursThenTheirs, TheirsThenOurs }

  val conflicts: List<Part.Conflict> get() = parts.filterIsInstance<Part.Conflict>()

  /** The file with every conflict answered by [choices] (by index); null while one is unanswered. */
  fun resolve(choices: Map<Int, Choice>, trailingNewline: Boolean = true): String? {
    val out = ArrayList<String>()
    for (part in parts) {
      when (part) {
        is Part.Clean -> out += part.lines
        is Part.Conflict -> out += when (choices[part.index] ?: return null) {
          Choice.Ours -> part.ours
          Choice.Theirs -> part.theirs
          Choice.OursThenTheirs -> part.ours + part.theirs
          Choice.TheirsThenOurs -> part.theirs + part.ours
        }
      }
    }
    return out.joinToString("\n") + if (trailingNewline && out.isNotEmpty()) "\n" else ""
  }

  companion object {
    /** Splits [text] at `<<<<<<<`, `|||||||`, `=======` and `>>>>>>>`; an unterminated block stays clean text. */
    fun parse(text: String): ConflictFile {
      val lines = text.removeSuffix("\n").split("\n")
      val parts = ArrayList<Part>()
      val clean = ArrayList<String>()
      var i = 0
      var index = 0
      while (i < lines.size) {
        val line = lines[i]
        if (!line.startsWith("<<<<<<<")) {
          clean += line
          i++
          continue
        }
        val block = readBlock(lines, i, index)
        if (block == null) {
          clean += line
          i++
          continue
        }
        if (clean.isNotEmpty()) parts += Part.Clean(clean.toList()).also { clean.clear() }
        parts += block.first
        i = block.second
        index++
      }
      if (clean.isNotEmpty()) parts += Part.Clean(clean.toList())
      return ConflictFile(parts)
    }

    private fun readBlock(lines: List<String>, start: Int, index: Int): Pair<Part.Conflict, Int>? {
      val ours = ArrayList<String>()
      val theirs = ArrayList<String>()
      var base: ArrayList<String>? = null
      var section = 0 // 0 ours, 1 base, 2 theirs
      var i = start + 1
      while (i < lines.size) {
        val line = lines[i]
        when {
          section == 0 && line.startsWith("|||||||") -> { base = ArrayList(); section = 1 }
          section < 2 && line.startsWith("=======") -> section = 2
          section == 2 && line.startsWith(">>>>>>>") -> {
            val conflict = Part.Conflict(
              index, ours, theirs, base,
              oursLabel = lines[start].removePrefix("<<<<<<<").trim(),
              theirsLabel = line.removePrefix(">>>>>>>").trim(),
            )
            return conflict to i + 1
          }
          section == 0 -> ours += line
          section == 1 -> base!! += line
          else -> theirs += line
        }
        i++
      }
      return null
    }
  }
}

/** Paths git left conflicted in the session's worktree. */
suspend fun GitWorkspace.conflictedPaths(): List<String>? =
  call(Commands.GetSessionConflicts, CommandsTypes.GetSessionConflictsParams(sessionId))

suspend fun GitWorkspace.conflict(path: String): ConflictBlobs? =
  call(Commands.GitGetConflict, CommandsTypes.GitGetConflictParams(sessionId, path))

/** Writes the resolved file and stages it, which is what marks it resolved. */
suspend fun GitWorkspace.resolve(path: String, contents: String): Boolean {
  call(Commands.GitWriteConflictMerged, CommandsTypes.GitWriteConflictMergedParams(sessionId, path, contents)) ?: return false
  return act(Commands.GitMarkResolved, CommandsTypes.GitMarkResolvedParams(sessionId, path))
}

/** Finishes the merge, rebase or cherry-pick in progress once nothing is conflicted. */
suspend fun GitWorkspace.continueOperation(kind: GitInProgressKind): Boolean = when (kind) {
  GitInProgressKind.rebase -> act(Commands.GitContinueRebase, CommandsTypes.GitContinueRebaseParams(sessionId))
  GitInProgressKind.cherryPick -> act(Commands.GitContinueCherryPick, CommandsTypes.GitContinueCherryPickParams(sessionId))
  else -> act(Commands.GitContinueMerge, CommandsTypes.GitContinueMergeParams(sessionId))
}

suspend fun GitWorkspace.abortOperation(kind: GitInProgressKind): Boolean = when (kind) {
  GitInProgressKind.rebase -> act(Commands.GitAbortRebase, CommandsTypes.GitAbortRebaseParams(sessionId))
  GitInProgressKind.cherryPick -> act(Commands.GitAbortCherryPick, CommandsTypes.GitAbortCherryPickParams(sessionId))
  else -> act(Commands.GitAbortMerge, CommandsTypes.GitAbortMergeParams(sessionId))
}
