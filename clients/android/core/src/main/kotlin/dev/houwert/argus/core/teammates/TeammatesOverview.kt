package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.kit.util.Labels
import java.time.Instant
import java.time.ZoneId
import java.util.Locale

/** What a teammate card says it last did, by the spec's precedence: work, a failed turn, a conversation. */
sealed interface TeammateLastLine {
  data class Working(val duty: String?) : TeammateLastLine
  data class Failed(val reason: String) : TeammateLastLine
  data class Message(val text: String, val surface: TeammateThreadSurface) : TeammateLastLine
  /** No conversation, but the tagline already says who it is. */
  data object None : TeammateLastLine
  data object Empty : TeammateLastLine
}

/** One part of the Now strip, which opens what it counts. */
data class NowPart(val kind: Kind, val label: String) {
  enum class Kind(val wire: String) { Working("working"), Reports("reports"), Upcoming("upcoming") }
}

/** The teammates list's wording and ordering, shared by Android and Windows/Linux (`spec/composites/teammates-list.md`). */
object TeammatesOverview {
  const val BACKGROUND_LIMIT = 5
  /** Narrower than this is a phone: one column, chips for the Now strip. */
  const val WIDE_DP = 600f
  const val MAX_WIDTH_DP = 1040f
  const val GAP_DP = 12f
  private const val MIN_CARD_DP = 300f

  /** Cards per row for a column [widthDp] wide on a window [windowDp] wide: at least 300dp each, one to three. */
  fun columns(windowDp: Float, widthDp: Float): Int =
    if (windowDp < WIDE_DP) 1 else ((widthDp + GAP_DP) / (MIN_CARD_DP + GAP_DP)).toInt().coerceIn(1, 3)

  fun lastLine(summary: TeammateSummary): TeammateLastLine {
    val thread = summary.latestThread
    return when {
      summary.working == true -> TeammateLastLine.Working(summary.workingDuty?.takeIf { it.isNotBlank() })
      thread?.failure != null -> TeammateLastLine.Failed(thread.failure!!.reason)
      thread != null && thread.lastSaid.isNotEmpty() -> TeammateLastLine.Message(thread.lastSaid, thread.surface)
      summary.teammate.tagline.isNotBlank() -> TeammateLastLine.None
      else -> TeammateLastLine.Empty
    }
  }

  fun lastLineText(line: TeammateLastLine): String? = when (line) {
    is TeammateLastLine.Working -> "Working on ${line.duty ?: "a duty"}"
    is TeammateLastLine.Failed -> "Couldn't finish: ${line.reason}"
    is TeammateLastLine.Message -> line.text
    TeammateLastLine.None -> null
    TeammateLastLine.Empty -> "No conversations yet"
  }

  fun duties(teammateId: String, automations: List<RemoteAutomation>): List<RemoteAutomation> =
    automations.filter { it.teammateId == teammateId }

  /** Its earliest scheduled duty; paused duties don't run. */
  fun nextDutyAt(teammateId: String, automations: List<RemoteAutomation>): Double? =
    duties(teammateId, automations).filter { it.enabled }.mapNotNull { it.nextRunAt }.minOrNull()

  /** "3 duties · next at 9:00", "3 duties · on a trigger", "No duties", "3 duties · paused". */
  fun footer(
    summary: TeammateSummary,
    automations: List<RemoteAutomation>,
    now: Instant = Instant.now(),
    zone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
  ): String {
    val count = summary.dutyCount.toInt()
    if (count == 0) return "No duties"
    val duties = "$count ${if (count == 1) "duty" else "duties"}"
    if (!summary.teammate.enabled) return "$duties · paused"
    nextDutyAt(summary.teammate.id, automations)?.let { return "$duties · next ${Labels.clockTime(it, now, zone, locale).removePrefix("at ")}" }
    // Until the automations load, it can't tell scheduled from triggered.
    return if (duties(summary.teammate.id, automations).isEmpty()) duties else "$duties · on a trigger"
  }

  /** The Now strip: who is working, unread reports and the next duty; empty hides it. */
  fun nowParts(
    summaries: List<TeammateSummary>,
    automations: List<RemoteAutomation>,
    now: Instant = Instant.now(),
    zone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
  ): List<NowPart> = buildList {
    val working = summaries.count { it.working == true }
    if (working > 0) add(NowPart(NowPart.Kind.Working, "$working working now"))
    val unread = summaries.count { it.hasUnreadReport }
    if (unread > 0) add(NowPart(NowPart.Kind.Reports, "$unread new report${if (unread == 1) "" else "s"}"))
    val next = summaries.filter { it.teammate.enabled }.mapNotNull { nextDutyAt(it.teammate.id, automations) }.minOrNull()
    if (next != null) add(NowPart(NowPart.Kind.Upcoming, "next duty ${Labels.clockTime(next, now, zone, locale)}"))
  }

  /** The working part opens the first working teammate. */
  fun firstWorking(summaries: List<TeammateSummary>): TeammateSummary? = summaries.firstOrNull { it.working == true }

  /** Automations no teammate runs, soonest next run first, then the most recently run. */
  fun background(automations: List<RemoteAutomation>): List<RemoteAutomation> =
    automations.filter { it.teammateId == null }.sortedWith(
      compareBy<RemoteAutomation> { nextRun(it) == null }
        .thenBy { nextRun(it) ?: 0.0 }
        .thenByDescending { it.lastRunAt ?: 0.0 }
        .thenBy { it.name.lowercase() },
    )

  /** A compact row's trailing time: when it runs next, else when it last ran. */
  fun backgroundTime(automation: RemoteAutomation, nowMillis: Double = System.currentTimeMillis().toDouble()): String? =
    nextRun(automation)?.let { Labels.until(it, nowMillis) }
      ?: automation.lastRunAt?.let { Labels.timeAgo(it, nowMillis) }

  private fun nextRun(automation: RemoteAutomation): Double? = automation.nextRunAt?.takeIf { automation.enabled }
}
