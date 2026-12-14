package dev.houwert.argus.core.routing

/**
 * A session's git sub-view: `/sessions/:sessionId/git/:gitView`, as in `docs/routing.md`.
 * Ref routes (`branches/:name`, `tags/:name`) show the history filtered to that ref.
 */
sealed interface GitRoute {
  data object Working : GitRoute
  /** `working?path=&staged=1`: the working copy with one file's diff open, its staged half when [staged]. */
  data class WorkingFile(val path: String, val staged: Boolean = false) : GitRoute
  /** The session branch's own commits against its base. */
  data object Branch : GitRoute
  data object History : GitRoute
  /** `history?commit=`: the history with one commit's details open. */
  data class Commit(val hash: String) : GitRoute
  data object Stashes : GitRoute
  data object Reflog : GitRoute
  data object Conflicts : GitRoute
  /** `conflicts?path=`: one conflicted file open in the resolver. */
  data class ConflictFile(val path: String) : GitRoute
  /** History filtered to a branch; null is the bare `/git/branches`, all branches. */
  data class Branches(val name: String? = null) : GitRoute
  data class Tags(val name: String) : GitRoute
  data object Submodules : GitRoute
  data object Bisect : GitRoute
  data object Hooks : GitRoute
  data class Compare(val left: String, val right: String) : GitRoute
  data class Blame(val path: String? = null, val ref: String? = null) : GitRoute
  data object Settings : GitRoute
  data object PullRequests : GitRoute
  /** `pull-requests?number=`: one of the repository's pull requests open. */
  data class PullRequest(val number: Int) : GitRoute
  /** `actions?run=&job=`: the repository's GitHub Actions runs, one run open, and that run's job log. */
  data class Actions(val run: Long? = null, val job: Long? = null) : GitRoute
  /** `actions/workflow-file?path=&ref=`: a workflow file as it is at a ref, read-only. */
  data class ActionsWorkflowFile(val path: String, val ref: String) : GitRoute
  data object BranchesReview : GitRoute
  data class InteractiveRebase(val from: String) : GitRoute
  /** The review guide: an agent-written tour of the branch's changes. */
  data object Guide : GitRoute
  /** The session's agent turns, newest first, with one turn's diff open; null is the newest. */
  data class Timeline(val turn: String? = null) : GitRoute

  /** The `:gitView` segment, never a ref name or a path: what telemetry may see. */
  val segment: String
    get() = when (this) {
      Working, is WorkingFile -> "working"
      Branch -> "branch"
      History, is Commit -> "history"
      Stashes -> "stashes"
      Reflog -> "reflog"
      Conflicts, is ConflictFile -> "conflicts"
      is Branches -> if (name == null) "branches" else "branches/:branchName"
      is Tags -> "tags/:tagName"
      Submodules -> "submodules"
      Bisect -> "bisect"
      Hooks -> "hooks"
      is Compare -> "compare"
      is Blame -> "blame"
      Settings -> "settings"
      PullRequests, is PullRequest -> "pull-requests"
      is Actions -> "actions"
      is ActionsWorkflowFile -> "actions/workflow-file"
      BranchesReview -> "branches-review"
      is InteractiveRebase -> "interactive-rebase"
      Guide -> "guide"
      is Timeline -> "timeline"
    }

  /** The ref a history route is filtered to, if any. */
  val historyRef: String?
    get() = when (this) {
      is Branches -> name
      is Tags -> name
      else -> null
    }

  /** Ref routes render the history view. */
  val showsHistory: Boolean get() = this == History || this is Commit || this is Branches || this is Tags

  /** Views that only make sense on the project-root session. */
  val isProjectScope: Boolean
    get() = when (this) {
      History, is Commit, is Branches, is Tags, Submodules, Bisect, Hooks, Settings, PullRequests, is PullRequest, is Actions, is ActionsWorkflowFile, BranchesReview -> true
      else -> false
    }

  /** What follows `/git/` in a path, query included. */
  val pathSuffix: String get() = gitPathSuffix(this)

  companion object {
    /**
     * `/git/<segments>?<query>`: decoded segments after `git` and the query items. Bare `/git` is
     * the working copy; a ref may arrive as one encoded segment or spread over several.
     */
    fun parse(segments: List<String>, query: Map<String, String>): GitRoute? = parseGitRoute(segments, query)
  }
}
