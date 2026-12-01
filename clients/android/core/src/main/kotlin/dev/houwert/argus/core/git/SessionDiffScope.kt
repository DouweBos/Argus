package dev.houwert.argus.core.git

import dev.houwert.argus.core.stores.StoreEvent
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionTurn
import dev.houwert.argus.kit.protocol.generated.SessionPullRequest
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState

/** What a session's diff covers: the working copy, one agent turn, the whole branch, or its pull request as pushed. */
sealed interface SessionDiffScope {
  data object Uncommitted : SessionDiffScope
  data object LastTurn : SessionDiffScope
  data class Turn(val turn: RemoteSessionTurn) : SessionDiffScope
  data object Branch : SessionDiffScope
  /** Base to the pull request's head commit: what reviewers and CI see, not the worktree since. */
  data object PullRequest : SessionDiffScope

  val title: String
    get() = when (this) {
      Uncommitted -> "Uncommitted"
      LastTurn -> "Last Turn"
      is Turn -> "Turn ${turn.number}"
      Branch -> "Whole Branch"
      PullRequest -> "Pull Request"
    }

  /** The turn it shows, picked out of [turns]: the latest for [LastTurn]. */
  fun turn(turns: List<RemoteSessionTurn>): RemoteSessionTurn? = when (this) {
    LastTurn -> turns.lastOrNull()
    is Turn -> turns.firstOrNull { it.checkpointId == turn.checkpointId }
    Uncommitted, Branch, PullRequest -> null
  }

  /** How a review comment names what it was written against. A number, not "last", since more turns may follow. */
  fun reviewScope(turns: List<RemoteSessionTurn>): String = when (this) {
    Uncommitted -> "uncommitted changes"
    Branch -> "changes on the whole branch"
    PullRequest -> "pull request as pushed"
    LastTurn, is Turn -> turn(turns)?.let { "changes from turn ${it.number}" } ?: "changes from the last turn"
  }

  /** The scope as one route-friendly string: `working`, `branch`, `pull_request`, `turn` (the latest) or `turn:<checkpoint>`. */
  val mode: String
    get() = when (this) {
      Uncommitted -> "working"
      Branch -> "branch"
      PullRequest -> "pull_request"
      LastTurn -> "turn"
      is Turn -> "turn:${turn.checkpointId}"
    }

  /** For telemetry: which kind of scope, never which turn. */
  val kind: StoreEvent.DiffScopeKind
    get() = when (this) {
      Uncommitted -> StoreEvent.DiffScopeKind.Uncommitted
      LastTurn -> StoreEvent.DiffScopeKind.LastTurn
      is Turn -> StoreEvent.DiffScopeKind.Turn
      Branch -> StoreEvent.DiffScopeKind.Branch
      PullRequest -> StoreEvent.DiffScopeKind.PullRequest
    }

  companion object {
    /** What a pull request's comments say they're about: `pull request #482 at 1a2b3c4`. */
    fun pullRequestReviewScope(number: Int?, headSha: String?): String =
      "pull request" + (number?.let { " #$it" } ?: "") + (headSha?.let { " at ${it.take(7)}" } ?: " as pushed")

    /** Reads [mode] back, finding a pinned turn in [turns]; one that's gone reads as the last turn. */
    fun fromMode(mode: String, turns: List<RemoteSessionTurn>): SessionDiffScope = when (mode) {
      "working" -> Uncommitted
      "branch" -> Branch
      "pull_request" -> PullRequest
      else -> {
        val id = if (mode.startsWith("turn:")) mode.removePrefix("turn:") else null
        turns.firstOrNull { it.checkpointId == id }?.let { Turn(it) } ?: LastTurn
      }
    }

    /** `sessions.diff`'s mode and turn for a [mode] string, without needing the turns. */
    fun wire(mode: String): Pair<String, String?> =
      if (mode.startsWith("turn:")) "turn" to mode.removePrefix("turn:") else mode to null
  }
}

/** A scoped diff's text; for a pull request, the pushed head it ends at and whether the worktree has moved past it. */
data class ScopedDiff(val diff: String, val headSha: String? = null, val moved: Boolean = false)

/** The pull request the Changes view can show as pushed: an open or draft one. */
val RemoteSession.reviewablePullRequest: SessionPullRequest?
  get() = pullRequest?.takeIf { it.state == SessionPullRequestState.open || it.state == SessionPullRequestState.draft }
