package dev.houwert.argus.core.ci

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiCardUnavailable
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.GatewayErrorPayload
import java.time.Duration
import java.time.Instant

/** A card's last read; [stale] when the reads since failed, so it shows "Updated 3m ago" and stops ticking. */
data class CiCardEntry<T>(val card: T, val readAt: Instant, val stale: Boolean = false)

/** Where opening a run, or one of its jobs, goes: a session's Actions route, or GitHub. */
sealed interface CiTarget {
  data class Route(val path: String) : CiTarget
  data class Web(val url: String) : CiTarget
}

/** What the live Actions run and pull request checks cards show, and when they read again. */
object CiCards {
  /** Job rows shown before "N more jobs". */
  const val ROW_CAP = 5
  const val REFRESH_SECONDS = 10L

  val CiRunCard.isActive: Boolean get() = unavailable == null && run?.status?.isActive == true
  val CiChecksCard.isActive: Boolean get() = unavailable == null && rows.any { it.status.isActive }

  /**
   * Whether a card on screen reads (again): never read, its last read failed, or still going. A
   * finished card read once stays put, so a transcript reopened later costs one read per run.
   */
  fun <T> needsRead(entry: CiCardEntry<T>?, denied: Boolean = false, active: (T) -> Boolean): Boolean =
    !denied && (entry == null || entry.stale || active(entry.card))

  /** A scoped grant can't read Actions: the card shows nothing, only the pill, and never asks again. */
  fun isDenied(error: Throwable): Boolean = when (error) {
    is TransportException.Gateway -> error.payload.isCapabilityDenied
    is GatewayErrorPayload -> error.isCapabilityDenied
    else -> false
  }

  /** An expanded list ("N more jobs", or a folded run's "7 jobs passed") ends in "Show fewer", which folds it back. */
  fun showsFewer(rows: Int, folded: Boolean, expanded: Boolean, cap: Int = ROW_CAP): Boolean = expanded && (folded || rows > cap)

  /**
   * A read's result over the last one: a rate-limited answer or a failed read ([card] null) keeps
   * the last state, marked stale; with nothing read yet a rate-limited card shows as it is.
   */
  fun <T> merge(previous: CiCardEntry<T>?, card: T?, unavailable: (T) -> CiCardUnavailable?, now: Instant): CiCardEntry<T>? = when {
    card == null -> previous?.copy(stale = true)
    unavailable(card) == CiCardUnavailable.rateLimited -> previous?.copy(stale = true) ?: CiCardEntry(card, now, stale = true)
    else -> CiCardEntry(card, now)
  }

  /** A cancelled run's unfinished jobs read as cancelled, stopped when the run did; everything else as the host sent it. */
  fun rows(card: CiRunCard): List<CiCardRow> =
    if (card.run?.status != CiStatus.cancelled) card.rows
    else card.rows.map { if (it.status.isActive) it.copy(status = CiStatus.cancelled, completedAt = it.completedAt ?: card.run?.updatedAt) else it }

  /** A finished run that went well folds its jobs behind "7 jobs passed". */
  fun folds(run: CiRun): Boolean = run.status == CiStatus.success || run.status == CiStatus.skipped || run.status == CiStatus.neutral

  /** "7 jobs passed", "1 job", for a folded run. */
  fun foldedLabel(run: CiRun, count: Int): String {
    val jobs = if (count == 1) "1 job" else "$count jobs"
    return if (run.status == CiStatus.success) "$jobs passed" else jobs
  }

  /** The rows shown and how many wait behind "N more jobs". */
  fun shown(rows: List<CiCardRow>, expanded: Boolean, cap: Int = ROW_CAP): Pair<List<CiCardRow>, Int> =
    if (expanded || rows.size <= cap) rows to 0 else rows.take(cap) to rows.size - cap

  fun moreLabel(hidden: Int, noun: String = "job"): String = if (hidden == 1) "1 more $noun" else "$hidden more ${noun}s"

  /** Rows that have finished, of all of them, for the progress bar. */
  fun done(rows: List<CiCardRow>): Int = rows.count { !it.status.isActive }

  /** "3 of 7 jobs done". */
  fun progressLabel(rows: List<CiCardRow>, noun: String = "job"): String = "${done(rows)} of ${rows.size} ${noun}s done"

  /**
   * The header's trailing time: "Queued 2m" while it waits, the elapsed time while it runs, the
   * total once done. [now] is the card's last read when stale, so it stops ticking.
   */
  fun elapsed(run: CiRun, now: Instant): String? = when (run.status) {
    CiStatus.queued -> short(run.createdAt, now)?.let { "Queued $it" }
    CiStatus.inProgress -> Ci.duration(run.startedAt ?: run.createdAt, null, now)
    else -> Ci.duration(run.startedAt ?: run.createdAt, run.updatedAt, now)
  }

  /** A row's duration, ticking while it runs; null while it waits. */
  fun rowDuration(row: CiCardRow, now: Instant): String? =
    if (row.status == CiStatus.queued) null else Ci.duration(row.startedAt, row.completedAt, now)

  /** "Build · step 4 of 9" for a running or failed job; a check from elsewhere shows its description. */
  fun rowDetail(row: CiCardRow): String? {
    val step = row.step
    if (step != null && (row.status == CiStatus.inProgress || row.status == CiStatus.failure)) {
      return "${step.name} · step ${step.number.toInt()} of ${step.count.toInt()}"
    }
    return row.description?.takeIf { it.isNotBlank() && row.jobId == null }
  }

  /** "feature/x · pull_request", "main · push · attempt 2". */
  fun subtitle(run: CiRun): String = listOfNotNull(
    run.branch,
    run.event,
    run.attempt.toInt().takeIf { it > 1 }?.let { "attempt $it" },
  ).joinToString(" · ")

  /** "Updated 3m ago", "Updated just now". */
  fun updatedLabel(readAt: Instant, now: Instant): String {
    val minutes = Duration.between(readAt, now).toMinutes()
    return when {
      minutes < 1 -> "Updated just now"
      minutes < 60 -> "Updated ${minutes}m ago"
      else -> "Updated ${minutes / 60}h ago"
    }
  }

  /**
   * Where a run, or one of its jobs, opens: the session's Actions route when the host named one,
   * else the run on GitHub.
   */
  fun target(sessionId: String?, repo: String?, runId: Long, jobId: Long? = null): CiTarget? = when {
    sessionId != null -> CiTarget.Route(ArgusRoute.SessionGit(sessionId, GitRoute.Actions(runId, jobId)).path)
    repo != null -> CiTarget.Web("https://github.com/$repo/actions/runs/$runId" + (jobId?.let { "/job/$it" } ?: ""))
    else -> null
  }

  /** A check row: an Actions job opens like a run's job; any other check opens its details page. */
  fun target(row: CiCardRow, sessionId: String?, repo: String?): CiTarget? {
    val run = row.runId?.toLong()
    return if (run != null) target(sessionId, repo, run, row.jobId?.toLong()) ?: row.url?.let(CiTarget::Web)
    else row.url?.let(CiTarget::Web)
  }

  private fun short(start: String?, now: Instant): String? {
    val from = start?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    val seconds = Duration.between(from, now).seconds.coerceAtLeast(0)
    return when {
      seconds < 60 -> "${seconds}s"
      seconds < 3600 -> "${seconds / 60}m"
      else -> "${seconds / 3600}h ${(seconds % 3600) / 60}m"
    }
  }
}
