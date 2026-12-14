package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import java.time.Duration
import java.time.Instant

/** Queued or running: worth polling while it's on screen. */
val CiStatus.isActive: Boolean get() = this == CiStatus.queued || this == CiStatus.inProgress

val CiStatus.label: String
  get() = when (this) {
    CiStatus.queued -> "Queued"
    CiStatus.inProgress -> "In progress"
    CiStatus.success -> "Success"
    CiStatus.failure -> "Failed"
    CiStatus.cancelled -> "Cancelled"
    CiStatus.skipped -> "Skipped"
    CiStatus.neutral -> "Neutral"
    else -> rawValue
  }

val CiRun.runId: Long get() = id.toLong()

/** The run list's filters; null is "any". */
data class CiRunFilter(val status: CiStatus? = null, val branch: String? = null, val workflowId: Long? = null) {
  val isEmpty: Boolean get() = status == null && branch == null && workflowId == null
}

object Ci {
  const val PAGE_SIZE = 30

  /**
   * A fresh first page over the runs already listed: the page wins for what it carries, and the
   * older ones loaded by paging stay below it. A short page is the whole list.
   */
  fun mergeFirstPage(page: List<CiRun>, existing: List<CiRun>, pageSize: Int = PAGE_SIZE): List<CiRun> {
    if (page.size < pageSize || existing.isEmpty()) return page
    val ids = page.mapTo(HashSet()) { it.id }
    val oldest = page.last().createdAt
    return page + existing.filter { it.id !in ids && it.createdAt <= oldest }
  }

  /** "4m 12s", "38s", "1h 3m": how long it took, or has been going for when it hasn't ended. */
  fun duration(start: String?, end: String?, now: Instant = Instant.now()): String? {
    val from = parse(start) ?: return null
    val to = parse(end) ?: now
    val seconds = Duration.between(from, to).seconds.coerceAtLeast(0)
    return when {
      seconds < 60 -> "${seconds}s"
      seconds < 3600 -> "${seconds / 60}m ${seconds % 60}s"
      else -> "${seconds / 3600}h ${(seconds % 3600) / 60}m"
    }
  }

  /** "1.4 MB", "312 KB", "88 B". */
  fun size(bytes: Long): String = when {
    bytes >= 1_048_576 -> String.format(java.util.Locale.ROOT, "%.1f MB", bytes / 1_048_576.0)
    bytes >= 1024 -> "${bytes / 1024} KB"
    else -> "$bytes B"
  }

  private fun parse(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }
}

/** One line of a job log, read for display: GitHub's timestamp gone, its `##[…]` markers turned into kinds. */
data class CiLogLine(val text: String, val kind: Kind) {
  enum class Kind { Plain, Group, Command, Error, Warning, Notice }
}

object CiLog {
  private val timestamp = Regex("""^﻿?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z ?""")
  private val markers = listOf(
    "##[group]" to CiLogLine.Kind.Group,
    "##[error]" to CiLogLine.Kind.Error,
    "##[warning]" to CiLogLine.Kind.Warning,
    "##[notice]" to CiLogLine.Kind.Notice,
    "##[command]" to CiLogLine.Kind.Command,
    "[command]" to CiLogLine.Kind.Command,
  )

  /** The log's lines without timestamps; `##[endgroup]` lines dropped, a trailing blank line too. */
  fun lines(text: String): List<CiLogLine> {
    val out = ArrayList<CiLogLine>()
    for (raw in text.split('\n')) {
      val line = raw.removeSuffix("\r").replaceFirst(timestamp, "")
      if (line.startsWith("##[endgroup]")) continue
      val marker = markers.firstOrNull { line.startsWith(it.first) }
      out += if (marker == null) CiLogLine(line, CiLogLine.Kind.Plain) else CiLogLine(line.removePrefix(marker.first), marker.second)
    }
    if (out.lastOrNull()?.text?.isEmpty() == true) out.removeAt(out.lastIndex)
    return out
  }
}
