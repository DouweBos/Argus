package dev.houwert.argus.core.ci

import dev.houwert.argus.core.ci.CiCards.isActive
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiCardRowStep
import dev.houwert.argus.kit.protocol.generated.CiCardUnavailable
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.GatewayErrorPayload
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CiCardsTest {
  private val now = Instant.parse("2026-12-15T10:10:00Z")

  private fun run(status: CiStatus, attempt: Int = 1) = CiRun(
    id = 91.0, number = 482.0, attempt = attempt.toDouble(), title = "fix: tokens", workflowId = 1.0, workflowName = "CI",
    workflowPath = ".github/workflows/ci.yml", event = "pull_request", branch = "fix/tokens", headSha = "abc", status = status,
    actor = "me", createdAt = "2026-12-15T10:00:00Z", updatedAt = "2026-12-15T10:06:30Z",
    startedAt = if (status == CiStatus.queued) null else "2026-12-15T10:01:00Z", url = "https://github.com/acme/web/actions/runs/91",
  )

  private fun row(id: Int, status: CiStatus, step: CiCardRowStep? = null, description: String? = null, job: Boolean = true) = CiCardRow(
    id = "job:$id", name = "job $id", status = status, startedAt = "2026-12-15T10:02:00Z",
    completedAt = if (status.isActive) null else "2026-12-15T10:04:05Z", step = step,
    runId = if (job) 91.0 else null, jobId = if (job) id.toDouble() else null, url = "https://example.com/$id", description = description,
  )

  private fun card(status: CiStatus, rows: List<CiCardRow> = emptyList(), unavailable: CiCardUnavailable? = null) =
    CiRunCard(repo = "acme/web", run = run(status), rows = rows, unavailable = unavailable, sessionId = "s1")

  @Test
  fun readsWhileGoingAndOnceWhenFinished() {
    assertTrue(CiCards.needsRead<CiRunCard>(null) { it.isActive })
    assertTrue(CiCards.needsRead(CiCardEntry(card(CiStatus.queued), now)) { it.isActive })
    assertTrue(CiCards.needsRead(CiCardEntry(card(CiStatus.inProgress), now)) { it.isActive })
    assertFalse(CiCards.needsRead(CiCardEntry(card(CiStatus.success), now)) { it.isActive })
    assertFalse(CiCards.needsRead(CiCardEntry(card(CiStatus.failure), now)) { it.isActive })
    assertTrue(CiCards.needsRead(CiCardEntry(card(CiStatus.success), now, stale = true)) { it.isActive })
    assertFalse(CiCards.needsRead(CiCardEntry(card(CiStatus.inProgress, unavailable = CiCardUnavailable.noGh), now)) { it.isActive })
  }

  @Test
  fun checksReadWhileAnyCheckIsPending() {
    val pending = CiChecksCard("acme/web", 482.0, "abc", listOf(row(1, CiStatus.success), row(2, CiStatus.queued)), null, "s1")
    val settled = pending.copy(rows = listOf(row(1, CiStatus.success), row(2, CiStatus.failure)))
    assertTrue(pending.isActive)
    assertFalse(settled.isActive)
  }

  @Test
  fun aFailedOrRateLimitedReadKeepsTheLastStateStale() {
    val first = CiCards.merge(null, card(CiStatus.inProgress), { it.unavailable }, now)!!
    assertFalse(first.stale)
    val later = now.plusSeconds(30)
    val failed = CiCards.merge(first, null, { it.unavailable }, later)!!
    assertTrue(failed.stale)
    assertEquals(now, failed.readAt)
    val limited = CiCards.merge(first, card(CiStatus.success, unavailable = CiCardUnavailable.rateLimited), { it.unavailable }, later)!!
    assertEquals(CiStatus.inProgress, limited.card.run?.status)
    assertTrue(limited.stale)
    assertNull(CiCards.merge<CiRunCard>(null, null, { it.unavailable }, later))
    val fresh = CiCards.merge(failed, card(CiStatus.success), { it.unavailable }, later)!!
    assertFalse(fresh.stale)
    assertEquals(later, fresh.readAt)
  }

  @Test
  fun capsRowsAtFiveAndCountsTheRest() {
    val rows = (1..7).map { row(it, CiStatus.success) }
    val (shown, hidden) = CiCards.shown(rows, expanded = false)
    assertEquals(5, shown.size)
    assertEquals(2, hidden)
    assertEquals("2 more jobs", CiCards.moreLabel(hidden))
    assertEquals("1 more job", CiCards.moreLabel(1))
    assertEquals(7 to 0, CiCards.shown(rows, expanded = true).let { it.first.size to it.second })
    assertEquals(3 to 0, CiCards.shown(rows.take(3), expanded = false).let { it.first.size to it.second })
  }

  @Test
  fun countsJobsDone() {
    val rows = listOf(row(1, CiStatus.success), row(2, CiStatus.failure), row(3, CiStatus.skipped), row(4, CiStatus.inProgress)) +
      (5..7).map { row(it, CiStatus.queued) }
    assertEquals("3 of 7 jobs done", CiCards.progressLabel(rows))
    assertEquals("3 of 7 checks done", CiCards.progressLabel(rows, "check"))
  }

  @Test
  fun foldsARunThatWentWell() {
    assertTrue(CiCards.folds(run(CiStatus.success)))
    assertTrue(CiCards.folds(run(CiStatus.skipped)))
    assertFalse(CiCards.folds(run(CiStatus.failure)))
    assertFalse(CiCards.folds(run(CiStatus.cancelled)))
    assertEquals("7 jobs passed", CiCards.foldedLabel(run(CiStatus.success), 7))
    assertEquals("1 job passed", CiCards.foldedLabel(run(CiStatus.success), 1))
  }

  @Test
  fun aCancelledRunsUnfinishedJobsReadAsCancelled() {
    val rows = CiCards.rows(card(CiStatus.cancelled, listOf(row(1, CiStatus.success), row(2, CiStatus.inProgress), row(3, CiStatus.queued))))
    assertEquals(listOf(CiStatus.success, CiStatus.cancelled, CiStatus.cancelled), rows.map { it.status })
  }

  @Test
  fun elapsedTicksWhileRunningAndTotalsWhenDone() {
    assertEquals("Queued 10m", CiCards.elapsed(run(CiStatus.queued), now))
    assertEquals("9m 0s", CiCards.elapsed(run(CiStatus.inProgress), now))
    assertEquals("9m 1s", CiCards.elapsed(run(CiStatus.inProgress), now.plusSeconds(1)))
    assertEquals("5m 30s", CiCards.elapsed(run(CiStatus.success), now))
    assertNull(CiCards.rowDuration(row(1, CiStatus.queued), now))
    assertEquals("8m 0s", CiCards.rowDuration(row(1, CiStatus.inProgress), now))
    assertEquals("2m 5s", CiCards.rowDuration(row(1, CiStatus.success), now))
  }

  @Test
  fun rowsNameTheRunningOrFailingStep() {
    val step = CiCardRowStep("Build", 4.0, 9.0)
    assertEquals("Build · step 4 of 9", CiCards.rowDetail(row(1, CiStatus.inProgress, step)))
    assertEquals("Build · step 4 of 9", CiCards.rowDetail(row(1, CiStatus.failure, step)))
    assertNull(CiCards.rowDetail(row(1, CiStatus.success, step)))
    assertEquals("Deployed to preview", CiCards.rowDetail(row(2, CiStatus.success, description = "Deployed to preview", job = false)))
  }

  @Test
  fun subtitleNamesBranchEventAndAttempt() {
    assertEquals("fix/tokens · pull_request", CiCards.subtitle(run(CiStatus.success)))
    assertEquals("fix/tokens · pull_request · attempt 2", CiCards.subtitle(run(CiStatus.queued, attempt = 2)))
  }

  @Test
  fun staleCardsSayWhenTheyWereRead() {
    assertEquals("Updated just now", CiCards.updatedLabel(now, now.plusSeconds(20)))
    assertEquals("Updated 3m ago", CiCards.updatedLabel(now, now.plusSeconds(200)))
  }

  @Test
  fun opensInTheSessionOrOnGitHub() {
    assertEquals(CiTarget.Route("/sessions/s1/git/actions?run=91"), CiCards.target("s1", "acme/web", 91))
    assertEquals(CiTarget.Route("/sessions/s1/git/actions?run=91&job=7"), CiCards.target("s1", "acme/web", 91, 7))
    assertEquals(CiTarget.Web("https://github.com/acme/web/actions/runs/91"), CiCards.target(null, "acme/web", 91))
    assertEquals(CiTarget.Web("https://github.com/acme/web/actions/runs/91/job/7"), CiCards.target(null, "acme/web", 91, 7))
    assertNull(CiCards.target(null, null, 91))
    assertEquals(CiTarget.Web("https://example.com/2"), CiCards.target(row(2, CiStatus.success, job = false), "s1", "acme/web"))
    assertEquals(CiTarget.Route("/sessions/s1/git/actions?run=91&job=3"), CiCards.target(row(3, CiStatus.failure), "s1", "acme/web"))
  }

  @Test
  fun expandedRowsFoldBackWithShowFewer() {
    assertFalse(CiCards.showsFewer(7, folded = false, expanded = false))
    assertTrue(CiCards.showsFewer(7, folded = false, expanded = true))
    assertFalse(CiCards.showsFewer(4, folded = false, expanded = true))
    assertTrue(CiCards.showsFewer(4, folded = true, expanded = true))
    assertFalse(CiCards.showsFewer(4, folded = true, expanded = false))
  }

  @Test
  fun aScopedGrantHidesTheCardAndNeverReadsAgain() {
    assertTrue(CiCards.isDenied(TransportException.Gateway(GatewayErrorPayload("capability_denied", "no"))))
    assertTrue(CiCards.isDenied(GatewayErrorPayload("capability_denied", "no")))
    assertFalse(CiCards.isDenied(TransportException.Gateway(GatewayErrorPayload("internal", "boom"))))
    assertFalse(CiCards.isDenied(TransportException.TimedOut()))
    assertFalse(CiCards.needsRead<CiRunCard>(null, denied = true) { it.isActive })
    assertFalse(CiCards.needsRead(CiCardEntry(card(CiStatus.inProgress), now, stale = true), denied = true) { it.isActive })
  }

  @Test
  fun rateLimitedBeforeAnyReadShowsAndKeepsRetrying() {
    val limited = CiCards.merge(null, CiRunCard("acme/web", null, emptyList(), CiCardUnavailable.rateLimited, null), { it.unavailable }, now)!!
    assertTrue(limited.stale)
    assertTrue(CiCards.needsRead(limited) { it.isActive })
  }
}
