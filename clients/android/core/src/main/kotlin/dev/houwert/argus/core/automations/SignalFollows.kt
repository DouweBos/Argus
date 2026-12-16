package dev.houwert.argus.core.automations

import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteSignalEventKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTrigger
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import dev.houwert.argus.kit.protocol.generated.SignalFollow
import dev.houwert.argus.kit.protocol.generated.SignalFollowKind
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/** An event the picker lists: its label and, for a follow-only one, when it fires. */
data class SignalEventOption(val kind: RemoteSignalEventKind, val label: String, val hint: String? = null)

/** Events that only fire from Following, under the source they come from. */
data class SignalEventGroup(val source: String, val events: List<SignalEventOption>)

val followEventGroups: List<SignalEventGroup> = listOf(
  SignalEventGroup(
    "Slack",
    listOf(
      SignalEventOption(RemoteSignalEventKind.threadReply, "New reply", "A followed thread gets a reply"),
      SignalEventOption(RemoteSignalEventKind.channelMessage, "New message", "A followed channel gets a message"),
      SignalEventOption(RemoteSignalEventKind.featureMentioned, "Mentions a feature", "A message names a followed PR's feature"),
    ),
  ),
  SignalEventGroup("GitHub", listOf(SignalEventOption(RemoteSignalEventKind.prComment, "New comment", "A followed PR gets a comment or review"))),
  SignalEventGroup(
    "Linear",
    listOf(
      SignalEventOption(RemoteSignalEventKind.projectIssue, "New issue", "An issue is opened in a followed project"),
      SignalEventOption(RemoteSignalEventKind.issueComment, "New comment", "A followed issue gets a comment"),
    ),
  ),
)

object SignalEvents {
  /** Every kind the editor shows, in picker order. */
  val shown: List<RemoteSignalEventKind> = signalEventOptions.map { it.first } + followEventGroups.flatMap { g -> g.events.map { it.kind } }

  /** The picked events in picker order; a kind the picker doesn't show stays, after them, so saving never drops it. */
  fun picked(selection: List<String>): List<RemoteSignalEventKind> {
    val known = shown.filter { it.rawValue in selection }
    val unknown = selection.distinct().filter { id -> shown.none { it.rawValue == id } }.map(::RemoteSignalEventKind)
    return known + unknown
  }
}

/** The time a daily signal run starts with. */
const val DEFAULT_DAILY_AT = "09:00"

private val dailyTime = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")

fun isDailyTime(value: String?): Boolean = value != null && dailyTime.matches(value)

/** Switching to daily starts at 09:00 unless a time was already set. */
fun RemoteSignalTrigger.withFire(fire: RemoteSignalTriggerFire): RemoteSignalTrigger =
  copy(fire = fire, dailyAt = if (fire == RemoteSignalTriggerFire.daily) dailyAt?.takeIf(::isDailyTime) ?: DEFAULT_DAILY_AT else dailyAt)

/**
 * The editor's draft after a follow change: the computer's follow list, and any event the change
 * turned on. Everything else stays as the user left it, unsaved edits included.
 */
fun RemoteAutomationDetail.withFollowsFrom(saved: RemoteAutomationDetail): RemoteAutomationDetail {
  val signal = signal ?: return copy(follows = saved.follows)
  val turnedOn = saved.signal?.on.orEmpty().filter { it !in signal.on }
  return copy(follows = saved.follows, signal = signal.copy(on = signal.on + turnedOn))
}

/** One row of the Following section. */
data class FollowRow(
  val follow: SignalFollow,
  /** Shown indented under the item it came from. */
  val derived: Boolean,
  val subtitle: String,
  /** Ends today or tomorrow: Extend leads its menu. */
  val endingSoon: Boolean,
)

data class FollowSections(val active: List<FollowRow>, val ended: List<FollowRow>) {
  val isEmpty: Boolean get() = active.isEmpty() && ended.isEmpty()
}

/** A Following row's menu items. */
enum class FollowMenuItem { Open, Extend, CatchUp, StopFollowing }

/** An Extend choice: its label and the new end, null for none. */
data class FollowExtension(val label: String, val endsAt: Double?)

object SignalFollows {
  /** Active and Ended, each with derived items right under their parent. */
  fun sections(follows: List<SignalFollow>, now: Double, zone: ZoneId = ZoneId.systemDefault()): FollowSections {
    val (ended, active) = follows.partition { it.endedAt != null }
    return FollowSections(nest(active, now, zone), nest(ended, now, zone))
  }

  private fun nest(follows: List<SignalFollow>, now: Double, zone: ZoneId): List<FollowRow> {
    val ids = follows.map { it.id }.toSet()
    // A child whose parent isn't in this group stands on its own.
    val roots = follows.filter { it.parentId == null || it.parentId !in ids }
    return roots.flatMap { root ->
      listOf(row(root, derived = false, now, zone)) +
        follows.filter { it.parentId == root.id }.map { row(it, derived = true, now, zone) }
    }
  }

  private fun row(follow: SignalFollow, derived: Boolean, now: Double, zone: ZoneId) =
    FollowRow(follow, derived, subtitle(follow, derived, now, zone), endingSoon(follow, now, zone))

  /** Ends today or tomorrow, as its subtitle says. */
  fun endingSoon(follow: SignalFollow, now: Double, zone: ZoneId = ZoneId.systemDefault()): Boolean {
    val end = follow.endsAt ?: return false
    return follow.endedAt == null && ChronoUnit.DAYS.between(date(now, zone), date(end, zone)) <= 1
  }

  /** Reason, a PR's feature terms (or "via #1234" for a derived item), and when it ends. */
  fun subtitle(follow: SignalFollow, derived: Boolean, now: Double, zone: ZoneId = ZoneId.systemDefault()): String {
    val lead = if (derived) follow.via?.let { "via $it" } else follow.reason.takeIf { it.isNotBlank() }
    val terms = follow.featureTerms.takeIf { follow.kind == SignalFollowKind.pullRequest && it.isNotEmpty() }?.joinToString(", ")
    return listOfNotNull(lead, terms, endLabel(follow, now, zone)).joinToString(" · ")
  }

  fun endLabel(follow: SignalFollow, now: Double, zone: ZoneId = ZoneId.systemDefault()): String {
    follow.endedAt?.let { return "ended ${day(it, zone, now)}" }
    val end = follow.endsAt ?: return "no end"
    val days = ChronoUnit.DAYS.between(date(now, zone), date(end, zone))
    return when {
      days <= 0 -> "ends today"
      days == 1L -> "ends tomorrow"
      else -> "until ${day(end, zone, now)}"
    }
  }

  /** Extend leads when it ends soon; Catch up only while it's followed, before Stop following. */
  fun menu(row: FollowRow): List<FollowMenuItem> {
    val lead = if (row.endingSoon) listOf(FollowMenuItem.Extend, FollowMenuItem.Open) else listOf(FollowMenuItem.Open, FollowMenuItem.Extend)
    val catchUp = if (row.follow.endedAt == null) listOf(FollowMenuItem.CatchUp) else emptyList()
    return lead + catchUp + FollowMenuItem.StopFollowing
  }

  /** 1 week, 2 weeks, 1 month and No end, counted from the current end or from now, whichever is later. */
  fun extensions(follow: SignalFollow, now: Double, zone: ZoneId = ZoneId.systemDefault()): List<FollowExtension> {
    val from = Instant.ofEpochMilli(maxOf(now, follow.endsAt?.takeIf { follow.endedAt == null } ?: now).toLong()).atZone(zone)
    fun ms(at: java.time.ZonedDateTime) = at.toInstant().toEpochMilli().toDouble()
    return listOf(
      FollowExtension("1 week", ms(from.plusDays(7))),
      FollowExtension("2 weeks", ms(from.plusDays(14))),
      FollowExtension("1 month", ms(from.plusMonths(1))),
      FollowExtension("No end", null),
    )
  }

  /** A followed PR's number, for opening it in the app. */
  fun pullRequest(follow: SignalFollow): Pair<String, Int>? {
    val repo = follow.ref.repo ?: return null
    val number = follow.ref.number ?: return null
    return if (follow.kind == SignalFollowKind.pullRequest) repo to number.toInt() else null
  }

  /** A followed Linear issue's identifier, for opening it in the app. */
  fun linearIssue(follow: SignalFollow): String? = follow.ref.identifier.takeIf { follow.kind == SignalFollowKind.linearIssue }

  /** What the empty section asks for: the teammate's handle, or the kinds a standalone automation can follow. */
  fun emptyMessage(handle: String?): String =
    if (handle != null) "Send @${handle.removePrefix("@")} a Slack thread, a channel or a pull request to follow."
    else "Add a Slack thread, a channel, a pull request, or a Linear issue or project to follow."

  private fun date(millis: Double, zone: ZoneId) = Instant.ofEpochMilli(millis.toLong()).atZone(zone).toLocalDate()

  /** "29 Dec", with the year when it isn't this one. */
  private fun day(millis: Double, zone: ZoneId, now: Double): String {
    val day = date(millis, zone)
    val pattern = if (day.year == date(now, zone).year) "d MMM" else "d MMM yyyy"
    return DateTimeFormatter.ofPattern(pattern, Locale.ENGLISH).format(day)
  }
}
