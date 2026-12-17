package dev.houwert.argus.core.pullrequests

import dev.houwert.argus.core.pullrequests.PullRequestVerdict.Action
import dev.houwert.argus.core.pullrequests.PullRequestVerdict.Icon
import dev.houwert.argus.core.pullrequests.PullRequestVerdict.Tone
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestReviewer
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.assertNull
import org.junit.Test

class PullRequestVerdictTest {
  @Test fun bypassOfferedOnlyWhenBlockedAndAllowed() {
    fun can(detail: RemotePullRequestDetail, control: Boolean = true) = PullRequestVerdict.offersBypass(detail, control)
    val failing = listOf(failing())
    assertTrue(can(prDetail(checks = failing, viewerCanBypass = true)))
    assertTrue(can(prDetail(checks = listOf(pending(required = true)), viewerCanBypass = true)))
    assertTrue(can(prDetail(reviewDecision = "REVIEW_REQUIRED", viewerCanBypass = true)))
    assertTrue(can(prDetail(reviewDecision = "CHANGES_REQUESTED", viewerCanBypass = true)))

    assertFalse(can(prDetail(checks = failing, viewerCanBypass = false)))
    assertFalse(can(prDetail(checks = failing, viewerCanBypass = null)))
    assertFalse(can(prDetail(checks = failing, viewerCanBypass = true), control = false))
    assertFalse(can(prDetail(checks = failing, mergeable = "CONFLICTING", viewerCanBypass = true)))
    assertFalse(can(prDetail(checks = failing, draft = true, viewerCanBypass = true)))
    assertFalse(can(prDetail(viewerCanBypass = true)))
    assertFalse(can(prDetail(state = "MERGED", merged = true, viewerCanBypass = true)))
    assertFalse(can(prDetail(state = "CLOSED", checks = failing, viewerCanBypass = true)))
  }

  @Test fun conflictsWinAndReasonListsTheRest() {
    val verdict = PullRequestVerdict.of(prDetail(draft = true, mergeable = "CONFLICTING", checks = listOf(failing(), failing(), passing())))
    assertEquals("Merge conflicts", verdict.headline)
    assertEquals("Also: 2 checks failing, draft", verdict.reason)
    assertEquals(Tone.Danger, verdict.tone)
    assertEquals(Action.ResolveInSession, verdict.action)
  }

  @Test fun draftOnlyAsksToBeMarkedReady() {
    val verdict = PullRequestVerdict.of(prDetail(draft = true, checks = listOf(passing())))
    assertEquals(PullRequestVerdict(Tone.Muted, Icon.Pencil, "Draft", "Mark it ready for review when it's done.", Action.ReadyForReview), verdict)
  }

  @Test fun nothingBlockingIsReadyToMerge() {
    val verdict = PullRequestVerdict.of(prDetail(checks = listOf(passing()), reviewDecision = "APPROVED"))
    assertEquals(PullRequestVerdict(Tone.Success, Icon.Check, "Ready to merge", "Nothing blocks merging.", Action.Merge), verdict)
  }

  @Test fun mergedWithItsBranchOffersToDeleteIt() {
    val verdict = PullRequestVerdict.of(prDetail(state = "MERGED", merged = true, headRefExists = true))
    assertEquals(PullRequestVerdict(Tone.Merged, Icon.Merge, "Merged into main", "The branch can be deleted.", Action.DeleteBranch), verdict)
    val gone = PullRequestVerdict.of(prDetail(state = "MERGED", merged = true, headRefExists = false))
    assertEquals("The branch was deleted.", gone.reason)
    assertNull(gone.action)
  }

  @Test fun closedOffersReopen() {
    val verdict = PullRequestVerdict.of(prDetail(state = "CLOSED"))
    assertEquals(PullRequestVerdict(Tone.Muted, Icon.Cross, "Closed without merge", "Reopen it to carry on.", Action.Reopen), verdict)
  }

  @Test fun requiredPendingCountsOnlyRequiredOnes() {
    val required = prDetail(checks = listOf(pending(required = true), pending(required = false), pending(required = false), passing()))
    assertEquals("1 required pending", PullRequestVerdict.of(required).headline)
    assertEquals("1 required pending", PullRequestMergeCells.of(required).checks)
    val optional = prDetail(checks = listOf(pending(), pending(), passing()))
    assertEquals("2 checks pending", PullRequestVerdict.of(optional).headline)
    assertEquals("Waiting for checks to finish.", PullRequestVerdict.of(optional).reason)
    // Only optional checks still running: nothing holds it back.
    val settled = prDetail(checks = listOf(check("success", required = true), pending(required = false)))
    assertEquals("Ready to merge", PullRequestVerdict.of(settled).headline)
  }

  @Test fun reasonKeepsBlockerOrder() {
    val verdict = PullRequestVerdict.of(prDetail(draft = true, checks = listOf(pending(), pending(), pending()), reviewDecision = "REVIEW_REQUIRED"))
    assertEquals("3 checks pending", verdict.headline)
    assertEquals("Also: review required, draft", verdict.reason)
    assertEquals(Tone.Warning, verdict.tone)
    assertNull(verdict.action)
  }

  @Test fun cellsSummariseChecksReviewsAndComments() {
    val cells = PullRequestMergeCells.of(
      prDetail(
        checks = listOf(passing(), passing()),
        reviewers = listOf(
          RemotePullRequestReviewer("a", state = "APPROVED"), RemotePullRequestReviewer("b", state = "CHANGES_REQUESTED"),
          RemotePullRequestReviewer("c", state = "REQUESTED"),
        ),
        unresolvedThreads = 2,
      ),
    )
    assertEquals(PullRequestMergeCells("All 2 passed", 2, 2, "1 approval · 1 change requested", "2 unresolved"), cells)
    val quiet = PullRequestMergeCells.of(prDetail(reviewers = listOf(RemotePullRequestReviewer("c", state = "REQUESTED")), comments = listOf(comment("1", "2026-01-01T00:00:00Z"))))
    assertEquals(PullRequestMergeCells("No checks", 0, 0, "1 requested", "1 comment"), quiet)
    assertEquals("No reviews", PullRequestMergeCells.of(prDetail()).reviews)
    assertEquals("1 failing", PullRequestMergeCells.of(prDetail(checks = listOf(failing(), pending()))).checks)
  }
}
