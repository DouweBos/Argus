package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCheck
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PullRequestChecksTest {
  private fun row(status: CiStatus) = CiCardRow(id = status.rawValue, name = "Integration", status = status)

  private val now = Instant.parse("2026-12-16T12:00:00Z")

  @Test
  fun groupsFailingInProgressSkippedPassedWithTheFirstTwoOpen() {
    val groups = PullRequestChecks.groups(
      listOf(CiStatus.success, CiStatus.skipped, CiStatus.inProgress, CiStatus.failure, CiStatus.queued, CiStatus.neutral, CiStatus.cancelled).map(::row),
    )
    assertEquals(listOf("2 failing checks", "2 in progress checks", "2 skipped checks", "1 successful check"), groups.map { it.label })
    assertEquals(listOf(true, true, false, false), groups.map { it.kind.startsOpen })
  }

  @Test
  fun namesAnActionsJobByItsWorkflowAndEvent() {
    val job = row(CiStatus.queued).copy(workflow = "Run tests", event = "pull_request")
    assertEquals("Run tests / Integration (pull_request)", PullRequestChecks.title(job))
    assertEquals("Integration", PullRequestChecks.title(row(CiStatus.success)))
  }

  @Test
  fun saysWhenItStartedOrHowLongItTook() {
    val running = row(CiStatus.inProgress).copy(startedAt = "2026-12-16T11:53:00Z", description = "This check has started...")
    assertEquals("Started 7 minutes ago — This check has started...", PullRequestChecks.detail(running, now))
    assertEquals("Skipped 7 minutes ago", PullRequestChecks.detail(row(CiStatus.skipped).copy(completedAt = "2026-12-16T11:53:00Z"), now))
    val failed = row(CiStatus.failure).copy(startedAt = "2026-12-16T11:50:00Z", completedAt = "2026-12-16T11:52:05Z")
    assertEquals("Failing after 2m", PullRequestChecks.detail(failed, now))
  }

  @Test
  fun opensAnActionsJobsRunAndOtherChecksOnTheWeb() {
    assertEquals(PullRequestChecks.Target.Run(9, 4), PullRequestChecks.target(row(CiStatus.failure).copy(runId = 9.0, jobId = 4.0)))
    assertEquals(PullRequestChecks.Target.Web("https://vercel.example/p"), PullRequestChecks.target(row(CiStatus.success).copy(url = "https://vercel.example/p")))
    assertNull(PullRequestChecks.target(row(CiStatus.success).copy(url = "javascript:x")))
  }

  @Test
  fun readsThePullRequestsOwnChecksUntilTheLiveReadLands() {
    val checks = listOf(
      RemotePullRequestCheck("Integration", status = "COMPLETED", conclusion = "TIMED_OUT", required = true, detailsUrl = "https://github.com/a/b/actions/runs/12/job/34"),
    )
    val rows = PullRequestChecks.rows(null, checks)
    assertEquals(CiStatus.failure, rows.first().status)
    assertEquals(12.0, rows.first().runId)
    assertEquals(34.0, rows.first().jobId)
    assertEquals(setOf("Integration"), PullRequestChecks.requiredNames(checks))
    val live = CiChecksCard(rows = listOf(row(CiStatus.success)))
    assertEquals(live.rows, PullRequestChecks.rows(live, checks))
    assertEquals(rows, PullRequestChecks.rows(CiChecksCard(rows = emptyList()), checks))
  }
}
