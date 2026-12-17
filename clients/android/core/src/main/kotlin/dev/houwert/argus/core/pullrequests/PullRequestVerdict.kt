package dev.houwert.argus.core.pullrequests

import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail

/** The merge box's answer to "can this merge?". The Mac and iPhone run the same algorithm. */
data class PullRequestVerdict(
  val tone: Tone,
  val icon: Icon,
  val headline: String,
  val reason: String,
  val action: Action?,
) {
  /** `Merged` is GitHub's merged purple. */
  enum class Tone { Success, Warning, Danger, Muted, Accent, Merged }
  enum class Icon { Check, Cross, Pending, Pencil, Merge }
  enum class Action { Merge, DeleteBranch, Reopen, ResolveInSession, ViewChecks, ReadyForReview }

  /** One thing standing between the PR and merging, worst first. */
  private data class Blocker(val tone: Tone, val icon: Icon, val headline: String, val short: String, val action: Action?, val reason: String)

  companion object {
    fun of(detail: RemotePullRequestDetail): PullRequestVerdict {
      if (detail.merged) {
        val exists = detail.headRefExists == true
        return PullRequestVerdict(
          Tone.Merged, Icon.Merge, "Merged into ${detail.baseRef}",
          if (exists) "The branch can be deleted." else "The branch was deleted.",
          if (exists) Action.DeleteBranch else null,
        )
      }
      if (detail.state.equals("CLOSED", ignoreCase = true)) {
        return PullRequestVerdict(Tone.Muted, Icon.Cross, "Closed without merge", "Reopen it to carry on.", Action.Reopen)
      }
      val blockers = blockers(detail)
      val first = blockers.firstOrNull()
        ?: return PullRequestVerdict(Tone.Success, Icon.Check, "Ready to merge", "Nothing blocks merging.", Action.Merge)
      val rest = blockers.drop(1)
      val reason = if (rest.isEmpty()) first.reason else "Also: " + rest.joinToString(", ") { it.short }
      return PullRequestVerdict(first.tone, first.icon, first.headline, reason, first.action)
    }

    /** "Bypass rules and merge": a non-draft blocked only by checks or reviews, for a viewer GitHub lets merge as an admin. */
    fun offersBypass(detail: RemotePullRequestDetail, control: Boolean): Boolean =
      control && detail.viewerCanBypass == true && !detail.merged && !detail.isDraft &&
        !detail.state.equals("CLOSED", ignoreCase = true) && detail.mergeable != "CONFLICTING" &&
        blockers(detail).isNotEmpty()

    private fun blockers(detail: RemotePullRequestDetail): List<Blocker> {
      val checks = PullRequestChecksSummary.of(detail)
      return buildList {
        if (detail.mergeable == "CONFLICTING") {
          add(Blocker(Tone.Danger, Icon.Cross, "Merge conflicts", "conflicts", Action.ResolveInSession, "Resolve the conflicts with ${detail.baseRef} before this can merge."))
        }
        if (checks.failing > 0) {
          val text = PullRequestChecksSummary.failingText(checks.failing)
          add(Blocker(Tone.Danger, Icon.Cross, text, text, Action.ViewChecks, "Fix the failing checks before merging."))
        }
        if (detail.reviewDecision == "CHANGES_REQUESTED") {
          add(Blocker(Tone.Danger, Icon.Cross, "Changes requested", "changes requested", null, "A reviewer asked for changes."))
        }
        checks.pendingText?.let { add(Blocker(Tone.Warning, Icon.Pending, it, it.lowercase(), null, "Waiting for checks to finish.")) }
        if (detail.reviewDecision == "REVIEW_REQUIRED") {
          add(Blocker(Tone.Warning, Icon.Pending, "Review required", "review required", null, "At least one approving review is required."))
        }
        if (detail.isDraft) {
          add(Blocker(Tone.Muted, Icon.Pencil, "Draft", "draft", Action.ReadyForReview, "Mark it ready for review when it's done."))
        }
      }
    }
  }
}

/** Counts behind the merge box's Checks cell and its blockers. */
data class PullRequestChecksSummary(val total: Int, val passed: Int, val failing: Int, val pending: Int, val pendingText: String?) {
  companion object {
    fun of(detail: RemotePullRequestDetail): PullRequestChecksSummary {
      val checks = detail.checks
      // Optional checks still running don't hold a PR back once any check is required.
      val anyRequired = checks.any { it.required == true }
      val pending = checks.count { it.tone == CheckTone.Warning && (!anyRequired || it.required == true) }
      val pendingText = when {
        pending == 0 -> null
        anyRequired -> "$pending required pending"
        else -> if (pending == 1) "1 check pending" else "$pending checks pending"
      }
      return PullRequestChecksSummary(
        total = checks.size,
        passed = checks.count { it.tone == CheckTone.Success },
        failing = checks.count { it.tone == CheckTone.Danger },
        pending = pending,
        pendingText = pendingText,
      )
    }

    fun failingText(count: Int): String = if (count == 1) "1 check failing" else "$count checks failing"
  }
}

/** The merge box's three cells. */
data class PullRequestMergeCells(val checks: String, val passed: Int, val total: Int, val reviews: String, val comments: String) {
  companion object {
    fun of(detail: RemotePullRequestDetail): PullRequestMergeCells {
      val summary = PullRequestChecksSummary.of(detail)
      val checks = when {
        summary.failing > 0 -> "${summary.failing} failing"
        summary.pendingText != null -> summary.pendingText
        summary.total > 0 -> "All ${summary.total} passed"
        else -> "No checks"
      }
      return PullRequestMergeCells(checks, summary.passed, summary.total, reviews(detail), comments(detail))
    }

    private fun reviews(detail: RemotePullRequestDetail): String {
      val reviewers = detail.reviewers.orEmpty()
      val approvals = reviewers.count { it.state == "APPROVED" }
      val changes = reviewers.count { it.state == "CHANGES_REQUESTED" }
      val requested = reviewers.count { it.state == "REQUESTED" }
      val parts = buildList {
        if (approvals > 0) add(if (approvals == 1) "1 approval" else "$approvals approvals")
        if (changes > 0) add(if (changes == 1) "1 change requested" else "$changes changes requested")
      }
      return when {
        parts.isNotEmpty() -> parts.joinToString(" · ")
        requested > 0 -> "$requested requested"
        else -> "No reviews"
      }
    }

    private fun comments(detail: RemotePullRequestDetail): String {
      val unresolved = detail.unresolvedThreads?.toInt() ?: 0
      if (unresolved > 0) return "$unresolved unresolved"
      val count = detail.comments.size
      return if (count == 1) "1 comment" else "$count comments"
    }
  }
}
