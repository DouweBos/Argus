package dev.houwert.argus.core.git

import dev.houwert.argus.core.stores.StoreEvent
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionTurn
import dev.houwert.argus.kit.protocol.generated.SessionPullRequest
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState

/** What a session's diff covers: the working copy, one agent turn, the whole branch, its pull request as pushed, or its branch stack. */
sealed interface SessionDiffScope {
  data object Uncommitted : SessionDiffScope
  data object LastTurn : SessionDiffScope
  data class Turn(val turn: RemoteSessionTurn) : SessionDiffScope
  data object Branch : SessionDiffScope
  /** Base to the pull request's head commit: what reviewers and CI see, not the worktree since. */
  data object PullRequest : SessionDiffScope
  /** Trunk to the top of the session's branch stack: every layer at once. */
  data object Stack : SessionDiffScope
  /** One layer of the stack against the layer it's built on. */
  data class Layer(val branch: String) : SessionDiffScope

  val title: String
    get() = when (this) {
      Uncommitted -> "Uncommitted"
      LastTurn -> "Last Turn"
      is Turn -> "Turn ${turn.number}"
      Branch -> "Whole Branch"
      PullRequest -> "Pull Request"
      Stack -> "Whole Stack"
      is Layer -> branch
    }

  /** The turn it shows, picked out of [turns]: the latest for [LastTurn]. */
  fun turn(turns: List<RemoteSessionTurn>): RemoteSessionTurn? = when (this) {
    LastTurn -> turns.lastOrNull()
    is Turn -> turns.firstOrNull { it.checkpointId == turn.checkpointId }
    Uncommitted, Branch, PullRequest, Stack, is Layer -> null
  }

  /** How a review comment names what it was written against. A number, not "last", since more turns may follow. */
  fun reviewScope(turns: List<RemoteSessionTurn>): String = when (this) {
    Uncommitted -> "uncommitted changes"
    Branch -> "changes on the whole branch"
    PullRequest -> "pull request as pushed"
    Stack -> "changes on the whole stack"
    is Layer -> "changes on layer $branch"
    LastTurn, is Turn -> turn(turns)?.let { "changes from turn ${it.number}" } ?: "changes from the last turn"
  }

  /** The scope as one route-friendly string: `working`, `branch`, `pull_request`, `turn` (the latest), `turn:<checkpoint>`, `stack` or `layer:<branch>`. */
  val mode: String
    get() = when (this) {
      Uncommitted -> "working"
      Branch -> "branch"
      PullRequest -> "pull_request"
      LastTurn -> "turn"
      is Turn -> "turn:${turn.checkpointId}"
      Stack -> "stack"
      is Layer -> "layer:$branch"
    }

  /** For telemetry: which kind of scope, never which turn. */
  val kind: StoreEvent.DiffScopeKind
    get() = when (this) {
      Uncommitted -> StoreEvent.DiffScopeKind.Uncommitted
      LastTurn -> StoreEvent.DiffScopeKind.LastTurn
      is Turn -> StoreEvent.DiffScopeKind.Turn
      Branch -> StoreEvent.DiffScopeKind.Branch
      PullRequest -> StoreEvent.DiffScopeKind.PullRequest
      Stack -> StoreEvent.DiffScopeKind.Stack
      is Layer -> StoreEvent.DiffScopeKind.Layer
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
      "stack" -> Stack
      else -> if (mode.startsWith("layer:")) Layer(mode.removePrefix("layer:")) else {
        val id = if (mode.startsWith("turn:")) mode.removePrefix("turn:") else null
        turns.firstOrNull { it.checkpointId == id }?.let { Turn(it) } ?: LastTurn
      }
    }

    /** `sessions.diff`'s mode, turn and layer for a [mode] string, without needing the turns. */
    fun wire(mode: String): DiffWire = when {
      mode.startsWith("turn:") -> DiffWire("turn", checkpointId = mode.removePrefix("turn:"))
      mode.startsWith("layer:") -> DiffWire("layer", branch = mode.removePrefix("layer:"))
      else -> DiffWire(mode)
    }

    /** Viewed marks belong to the branch and the working copy; turns, pull requests and stack layers are looks elsewhere. */
    fun tracksViewed(mode: String): Boolean = mode == "branch" || mode == "working"
  }
}

/** A diff scope as `sessions.diff` takes it: [checkpointId] for a turn, [branch] for a stack layer. */
data class DiffWire(val mode: String, val checkpointId: String? = null, val branch: String? = null)

/** A scoped diff's text; for a pull request, the pushed head it ends at and whether the worktree has moved past it. */
data class ScopedDiff(val diff: String, val headSha: String? = null, val moved: Boolean = false)

/** The pull request the Changes view can show as pushed: an open or draft one. */
val RemoteSession.reviewablePullRequest: SessionPullRequest?
  get() = pullRequest?.takeIf { it.state == SessionPullRequestState.open || it.state == SessionPullRequestState.draft }
