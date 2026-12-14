package dev.houwert.argus.core.pullrequests

import dev.houwert.argus.core.pullrequests.PullRequestTimeline.Entry
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.assertNull
import org.junit.Test

class PullRequestTimelineTest {
  private val detail = prDetail(
    comments = listOf(
      comment("c1", "2026-01-01T10:00:00Z"),
      comment("c2", "2026-01-03T10:00:00Z", author = "me", review = true, unresolved = true),
      comment("c3", "2026-01-05T10:00:00Z", review = true),
    ),
    commits = listOf(
      commit("a1", "2026-01-02T10:00:00Z"),
      commit("a2", "2026-01-02T11:00:00Z"),
      commit("a3", "2026-01-04T10:00:00Z"),
    ),
  )

  @Test fun commitsAreRowsAtTheirTime() {
    val timeline = PullRequestTimeline.of(detail, PullRequestTimelineFilter.All, null)
    val shape = timeline.entries.map {
      when (it) {
        is Entry.Comment -> it.comment.id
        is Entry.Commits -> it.commits.joinToString("+") { c -> c.oid }
      }
    }
    assertEquals(listOf("c1", "a1+a2", "c2", "a3", "c3"), shape)
    assertNull(timeline.newIndex)
  }

  @Test fun newDividerSitsAboveFirstNewerEntry() {
    val timeline = PullRequestTimeline.of(detail, PullRequestTimelineFilter.All, "2026-01-02T10:30:00Z")
    // The commit run splits where the divider falls.
    assertEquals(2, timeline.newIndex)
    assertEquals("a2", (timeline.entries[2] as Entry.Commits).commits.single().oid)
    assertEquals("a1", (timeline.entries[1] as Entry.Commits).commits.single().oid)
    assertNull(PullRequestTimeline.of(detail, PullRequestTimelineFilter.All, "2026-02-01T00:00:00Z").newIndex)
  }

  @Test fun filtersDropCommitsAndKeepTheirComments() {
    val unresolved = PullRequestTimeline.of(detail, PullRequestTimelineFilter.Unresolved, null).entries
    assertEquals(listOf("c2"), unresolved.map { (it as Entry.Comment).comment.id })
    val mine = PullRequestTimeline.of(detail, PullRequestTimelineFilter.Mine, null).entries
    assertEquals(listOf("c2"), mine.map { (it as Entry.Comment).comment.id })
  }

  @Test fun activityCountsWhatIsNewSinceTheLastVisit() {
    assertEquals("First visit", PullRequestTimeline.activity(detail, null))
    // c2 is the viewer's own, so it doesn't count.
    assertEquals("1 new comment · 1 new commit", PullRequestTimeline.activity(detail, "2026-01-02T12:00:00Z"))
    assertEquals("2 new comments · 3 new commits", PullRequestTimeline.activity(prDetail(comments = detail.comments, commits = detail.commits, viewer = "x"), "2026-01-01T12:00:00Z"))
    assertEquals("No new activity", PullRequestTimeline.activity(detail, "2026-02-01T00:00:00Z"))
  }

  @Test fun editNeedsPermission() {
    assertTrue(PullRequestDescription.canEdit(prDetail(viewerCanEdit = true), control = true))
    // Not its author or a maintainer, or a host too old to say.
    assertFalse(PullRequestDescription.canEdit(prDetail(viewerCanEdit = false), control = true))
    assertFalse(PullRequestDescription.canEdit(prDetail(viewerCanEdit = null), control = true))
    // A phone without control.
    assertFalse(PullRequestDescription.canEdit(prDetail(viewerCanEdit = true), control = false))
  }

  @Test fun reactionsAndSizeBar() {
    assertEquals("🚀", PullRequestReactions.emoji("ROCKET"))
    assertEquals(8, PullRequestReactions.all.size)
    assertEquals(5, pullRequestSizeSegments(100, 0))
    assertEquals(5, pullRequestSizeSegments(3567, 208))
    assertEquals(2, pullRequestSizeSegments(40, 60))
    assertEquals(0, pullRequestSizeSegments(0, 0))
  }
}
