package dev.houwert.argus.core.pullrequests

import dev.houwert.argus.kit.protocol.generated.RemotePullRequestComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommentKind
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommit
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import java.time.Instant

/** The Overview's comment filter. Commits show only under All. */
enum class PullRequestTimelineFilter(val label: String) { All("All"), Unresolved("Unresolved"), Mine("Mine") }

/** Comments and commits, oldest first, with where the "New" divider goes. */
data class PullRequestTimeline(val entries: List<Entry>, val newIndex: Int?) {
  sealed interface Entry {
    val key: String

    data class Comment(val comment: RemotePullRequestComment) : Entry {
      override val key get() = "comment:${comment.id}"
    }

    /** Consecutive commits, drawn as rows on the rail. */
    data class Commits(val commits: List<RemotePullRequestCommit>) : Entry {
      override val key get() = "commits:${commits.first().oid}"
    }
  }

  companion object {
    /** [lastVisitedAt] is the one pinned when the screen opened, so a live refresh never moves the divider. */
    fun of(detail: RemotePullRequestDetail, filter: PullRequestTimelineFilter, lastVisitedAt: String?): PullRequestTimeline {
      val since = lastVisitedAt?.let(::millis)
      val comments = detail.comments.filter { matches(it, filter, detail.viewerLogin) }.map { Timed(millis(it.createdAt), it) }
      val commits = if (filter == PullRequestTimelineFilter.All) detail.commits.orEmpty().map { Timed(millis(it.date), it) } else emptyList()
      // Stable, so a comment and a commit at the same instant keep comments first.
      val sorted = (comments + commits).sortedBy { it.at ?: Long.MIN_VALUE }
      val entries = mutableListOf<Entry>()
      var newIndex: Int? = null
      var run = mutableListOf<RemotePullRequestCommit>()
      fun flush() {
        if (run.isNotEmpty()) entries += Entry.Commits(run)
        run = mutableListOf()
      }
      for (item in sorted) {
        val isNew = since != null && item.at != null && item.at > since
        if (isNew && newIndex == null) {
          flush()
          newIndex = entries.size
        }
        when (val value = item.value) {
          is RemotePullRequestCommit -> run += value
          is RemotePullRequestComment -> {
            flush()
            entries += Entry.Comment(value)
          }
        }
      }
      flush()
      return PullRequestTimeline(entries, newIndex)
    }

    /** The sidebar's Activity line: what happened since the pinned last visit. */
    fun activity(detail: RemotePullRequestDetail, lastVisitedAt: String?): String {
      val since = lastVisitedAt?.let(::millis) ?: return "First visit"
      val comments = detail.comments.count { it.author != detail.viewerLogin && (millis(it.createdAt) ?: 0) > since }
      val commits = detail.commits.orEmpty().count { (millis(it.date) ?: 0) > since }
      val parts = buildList {
        if (comments > 0) add(if (comments == 1) "1 new comment" else "$comments new comments")
        if (commits > 0) add(if (commits == 1) "1 new commit" else "$commits new commits")
      }
      return if (parts.isEmpty()) "No new activity" else parts.joinToString(" · ")
    }

    /** A review with at least one inline comment still open. */
    fun isUnresolved(comment: RemotePullRequestComment): Boolean =
      comment.kind == RemotePullRequestCommentKind.review && comment.inlineComments.orEmpty().any { !it.isResolved }

    private fun matches(comment: RemotePullRequestComment, filter: PullRequestTimelineFilter, viewer: String?): Boolean = when (filter) {
      PullRequestTimelineFilter.All -> true
      PullRequestTimelineFilter.Unresolved -> isUnresolved(comment)
      PullRequestTimelineFilter.Mine -> viewer != null && comment.author == viewer
    }

    private fun millis(iso: String): Long? = runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()

    private class Timed(val at: Long?, val value: Any)
  }
}

/** Edit on the description: the code host says the viewer may (its author or a maintainer), and a phone needs control. */
object PullRequestDescription {
  fun canEdit(detail: RemotePullRequestDetail, control: Boolean): Boolean = control && detail.viewerCanEdit == true
}

/** GitHub's eight reactions, in its picker's order. */
object PullRequestReactions {
  val all: List<Pair<String, String>> = listOf(
    "THUMBS_UP" to "👍",
    "THUMBS_DOWN" to "👎",
    "LAUGH" to "😄",
    "HOORAY" to "🎉",
    "CONFUSED" to "😕",
    "HEART" to "❤️",
    "ROCKET" to "🚀",
    "EYES" to "👀",
  )

  fun emoji(content: String): String? = all.firstOrNull { it.first == content }?.second
}

/** The header's 5-segment size bar: how many segments are additions; the rest are deletions. */
fun pullRequestSizeSegments(additions: Int, deletions: Int, segments: Int = 5): Int {
  val total = additions + deletions
  if (total <= 0) return 0
  return Math.round(segments.toDouble() * additions / total).toInt().coerceIn(0, segments)
}
