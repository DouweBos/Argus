package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCheck
import java.time.Duration
import java.time.Instant

/**
 * A pull request's checks grouped as GitHub's merge box groups them (spec/composites/pull-request-detail.md),
 * as `client-core`'s `prChecks.ts` and ArgusCore's `PullRequestChecks`.
 */
object PullRequestChecks {
  enum class GroupKind(val wire: String, val noun: String) {
    Failing("failing", "failing"),
    InProgress("in_progress", "in progress"),
    Skipped("skipped", "skipped"),
    Passed("passed", "successful");

    /** Failing and in-progress groups start open, the rest folded. */
    val startsOpen: Boolean get() = this == Failing || this == InProgress
  }

  data class Group(val kind: GroupKind, val rows: List<CiCardRow>) {
    /** "2 failing checks". */
    val label: String get() = label(kind, rows.size)
  }

  /** Where a check opens: an Actions job's run inside the pull request, or any other check's details page. */
  sealed interface Target {
    data class Run(val runId: Long, val jobId: Long?) : Target
    data class Web(val url: String) : Target
  }

  fun groupOf(status: CiStatus): GroupKind = when (status) {
    CiStatus.failure, CiStatus.cancelled -> GroupKind.Failing
    CiStatus.queued, CiStatus.inProgress -> GroupKind.InProgress
    CiStatus.skipped, CiStatus.neutral -> GroupKind.Skipped
    else -> GroupKind.Passed
  }

  fun label(kind: GroupKind, count: Int): String = "$count ${kind.noun} check${if (count == 1) "" else "s"}"

  /** The groups that have checks, failing first; the host's order holds within each. */
  fun groups(rows: List<CiCardRow>): List<Group> = GroupKind.entries.mapNotNull { kind ->
    rows.filter { groupOf(it.status) == kind }.takeIf { it.isNotEmpty() }?.let { Group(kind, it) }
  }

  /** `Workflow / Job (event)`, or a check's own name outside Actions. */
  fun title(row: CiCardRow): String {
    val name = row.workflow?.let { "$it / ${row.name}" } ?: row.name
    return row.event?.let { "$name ($it)" } ?: name
  }

  /** Branch protection names the checks it requires. */
  fun requiredNames(checks: List<RemotePullRequestCheck>): Set<String> = checks.filter { it.required == true }.map { it.name }.toSet()

  /** "7 minutes ago", coarse as GitHub's. */
  fun ago(interval: Duration): String {
    val minutes = interval.toMinutes().coerceAtLeast(0)
    if (minutes < 1) return "just now"
    fun unit(n: Long, word: String) = "$n $word${if (n == 1L) "" else "s"} ago"
    if (minutes < 60) return unit(minutes, "minute")
    val hours = minutes / 60
    return if (hours < 24) unit(hours, "hour") else unit(hours / 24, "day")
  }

  /** `47s`, `2m`, `1h 12m`. */
  fun duration(interval: Duration): String {
    val sec = Math.round(interval.toMillis().coerceAtLeast(0) / 1000.0)
    if (sec < 60) return "${sec}s"
    if (sec < 3600) return "${sec / 60}m"
    val min = (sec % 3600) / 60
    return if (min == 0L) "${sec / 3600}h" else "${sec / 3600}h ${min}m"
  }

  /** "Started 7 minutes ago", "Failing after 2m", with a check's own description after a dash. */
  fun detail(row: CiCardRow, now: Instant): String {
    val started = instant(row.startedAt)
    val completed = instant(row.completedAt)
    val took = if (started != null && completed != null) duration(Duration.between(started, completed)) else null
    fun since(at: Instant) = ago(Duration.between(at, now))
    val phrase = when (row.status) {
      CiStatus.queued -> "Queued"
      CiStatus.inProgress -> started?.let { "Started ${since(it)}" } ?: "In progress"
      CiStatus.success -> took?.let { "Successful in $it" } ?: "Successful"
      CiStatus.failure -> took?.let { "Failing after $it" } ?: "Failing"
      CiStatus.cancelled -> took?.let { "Cancelled after $it" } ?: "Cancelled"
      CiStatus.skipped -> completed?.let { "Skipped ${since(it)}" } ?: "Skipped"
      else -> completed?.let { "Completed ${since(it)}" } ?: "Neutral"
    }
    val description = row.description?.takeIf { it.isNotEmpty() } ?: return phrase
    return "$phrase — $description"
  }

  /** An Actions job opens its run; any other check its details page (http/https only); null with neither. */
  fun target(row: CiCardRow): Target? {
    val run = row.runId?.toLong()
    if (run != null) return Target.Run(run, row.jobId?.toLong())
    val url = row.url ?: return null
    return if (WEB.containsMatchIn(url)) Target.Web(url) else null
  }

  /** The pull request's own checks as rows, until the live read lands or where it can't (GitLab). */
  fun rows(checks: List<RemotePullRequestCheck>): List<CiCardRow> = checks.mapIndexed { index, check ->
    val job = JOB.find(check.detailsUrl.orEmpty())
    CiCardRow(
      id = "pr:$index:${check.name}", name = check.name, status = status(check),
      runId = job?.groupValues?.get(1)?.toDoubleOrNull(), jobId = job?.groupValues?.get(2)?.toDoubleOrNull(),
      url = check.detailsUrl,
    )
  }

  /** The checks to list: the live read once it lands, else the pull request's own. */
  fun rows(live: CiChecksCard?, fallback: List<RemotePullRequestCheck>): List<CiCardRow> =
    if (live != null && live.unavailable == null && (live.rows.isNotEmpty() || fallback.isEmpty())) live.rows else rows(fallback)

  internal fun status(check: RemotePullRequestCheck): CiStatus = when (check.conclusion?.lowercase()) {
    "success" -> CiStatus.success
    "skipped" -> CiStatus.skipped
    "neutral" -> CiStatus.neutral
    "cancelled", "stale" -> CiStatus.cancelled
    null, "" -> if (check.status?.lowercase() == "in_progress") CiStatus.inProgress else CiStatus.queued
    else -> CiStatus.failure
  }

  private fun instant(raw: String?): Instant? = raw?.let { runCatching { Instant.parse(it) }.getOrNull() }

  private val JOB = Regex("""/actions/runs/(\d+)/job/(\d+)""")
  private val WEB = Regex("^https?://", RegexOption.IGNORE_CASE)
}
