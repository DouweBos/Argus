package dev.houwert.argus.core.git

import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.GitCommit

/** A name on a commit in the history: where HEAD is, a branch, a remote branch or a tag. */
data class RefLabel(val name: String, val kind: Kind) {
  enum class Kind { Head, Branch, Remote, Tag }
}

/** One history row: the commit, its graph cell and the refs pointing at it. */
data class HistoryEntry(val commit: GitCommit, val row: GraphRow, val refs: List<RefLabel>)

object GitHistory {
  /** `%D`: `HEAD -> main, origin/main, tag: v1.0`. A detached HEAD reads as plain `HEAD`. */
  fun refs(decoration: String, remotes: Set<String> = setOf("origin", "upstream")): List<RefLabel> =
    decoration.split(", ").filter { it.isNotBlank() }.flatMap { part ->
      when {
        part.startsWith("HEAD -> ") -> listOf(RefLabel(part.removePrefix("HEAD -> "), RefLabel.Kind.Head))
        part == "HEAD" -> listOf(RefLabel("HEAD", RefLabel.Kind.Head))
        part.startsWith("tag: ") -> listOf(RefLabel(part.removePrefix("tag: "), RefLabel.Kind.Tag))
        part.endsWith("/HEAD") -> emptyList()
        part.substringBefore('/', "") in remotes -> listOf(RefLabel(part, RefLabel.Kind.Remote))
        else -> listOf(RefLabel(part, RefLabel.Kind.Branch))
      }
    }

  /**
   * The entries for [commits] (newest first), or only those reachable from [ref] when it names a
   * branch or tag in view. A ref whose tip isn't among them gives nothing.
   */
  fun entries(commits: List<GitCommit>, ref: String? = null): List<HistoryEntry> {
    val shown = if (ref == null) commits else reachable(commits, ref)
    val rows = GitGraph.layout(shown.map { it.hash to GitGraph.parents(it.parentHash) })
    return shown.zip(rows) { commit, row -> HistoryEntry(commit, row, refs(commit.refs)) }
  }

  private fun reachable(commits: List<GitCommit>, ref: String): List<GitCommit> {
    val byHash = commits.associateBy { it.hash }
    val tip = commits.firstOrNull { c -> refs(c.refs).any { it.name == ref } } ?: return emptyList()
    val seen = HashSet<String>()
    val stack = ArrayDeque(listOf(tip.hash))
    while (stack.isNotEmpty()) {
      val hash = stack.removeLast()
      if (!seen.add(hash)) continue
      byHash[hash]?.let { stack.addAll(GitGraph.parents(it.parentHash)) }
    }
    return commits.filter { it.hash in seen }
  }
}

/** The newest [count] commits on every branch, `git log --date-order` order. */
suspend fun GitWorkspace.log(count: Int = 500): List<GitCommit>? =
  call(Commands.GitLog, CommandsTypes.GitLogParams(sessionId, count.toDouble(), allBranches = true))

/** A commit's patch against its first parent, empty for a merge. */
suspend fun GitWorkspace.commitPatch(hash: String): String? =
  call(Commands.GitShowCommit, CommandsTypes.GitShowCommitParams(sessionId, hash))
