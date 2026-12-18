package dev.houwert.argus.core.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.format.FormatStyle
import java.time.chrono.IsoChronology
import java.util.Locale

/**
 * When each transcript message was sent: which messages start a calendar day (a day divider) and
 * which start a run (a header line on the desktop). See spec/composites/transcript-time.md.
 */
object TranscriptTime {
  /** Messages from one sender closer together than this read as one run. */
  const val RUN_GAP_MS: Double = 5 * 60_000.0

  /** What a transcript row is to the timeline. */
  sealed interface Item {
    /** A message with something to read, from [sender] (see [senderKey]). */
    data class Message(val id: String, val sender: String, val timestamp: Double?) : Item

    /** A divider row (handoff, duty run, wake, change, note, thread anchor): can start a day, never a run. */
    data class Marker(val id: String, val timestamp: Double?) : Item

    /** Tool activity and work logs: no part in days or runs. */
    data object Activity : Item
  }

  /** What a message or marker shows besides itself. */
  data class Mark(
    /** Set on the first message of a day: the divider above it. */
    val day: LocalDate? = null,
    /** The first message of a run: the desktop draws its sender and time above it. */
    val header: Boolean = false,
  )

  /** Marks for every message and marker, by id. Activity gets none. */
  fun marks(items: List<Item>, zone: ZoneId = ZoneId.systemDefault()): Map<String, Mark> {
    val marks = HashMap<String, Mark>(items.size)
    var day: LocalDate? = null
    var sender: String? = null
    var last = 0.0
    for (item in items) {
      when (item) {
        Item.Activity -> Unit
        is Item.Marker -> {
          val ts = item.timestamp
          val itemDay = ts?.let { day(it, zone) }
          if (itemDay != null && itemDay != day) {
            day = itemDay
            sender = null
            marks[item.id] = Mark(day = itemDay)
          } else {
            marks[item.id] = Mark()
          }
        }
        is Item.Message -> {
          // Undated: joins the run before it and never starts a day.
          val ts = item.timestamp
          if (ts == null) {
            marks[item.id] = Mark()
            continue
          }
          val itemDay = day(ts, zone)
          var divider: LocalDate? = null
          if (itemDay != day) {
            divider = itemDay
            day = itemDay
            sender = null
          }
          val header = sender != item.sender || ts - last >= RUN_GAP_MS
          sender = item.sender
          last = ts
          marks[item.id] = Mark(divider, header)
        }
      }
    }
    return marks
  }

  /** A message's part in the timeline; anchors and Slack posts are known by the screen, not the message. */
  fun item(message: RemoteMessage, isThreadAnchor: Boolean = false, isSlackPost: Boolean = false): Item {
    if (message.handoff != null || message.dutyRun != null || message.wake != null || message.change != null ||
      message.note != null || isThreadAnchor || message.role == RemoteMessageRole.system
    ) {
      return Item.Marker(message.id, message.timestamp)
    }
    if (!isSlackPost && message.displayBlocks.isEmpty() && message.images.isNullOrEmpty() && message.command == null) {
      return Item.Activity
    }
    return Item.Message(message.id, senderKey(message), message.timestamp)
  }

  /** The user, each named author, and the agent are separate senders. */
  fun senderKey(message: RemoteMessage): String =
    if (message.role == RemoteMessageRole.user) "user:${message.author.orEmpty()}" else "agent"

  /** Who a header names: you, the person a message came from, or the agent. */
  fun senderName(message: RemoteMessage, agent: String): String =
    if (message.role == RemoteMessageRole.user) message.author ?: "You" else agent

  /** Someone besides the engineer and the agent wrote here: only then do header lines name senders. */
  fun hasThirdParty(messages: Iterable<RemoteMessage>): Boolean =
    messages.any { (it.role == RemoteMessageRole.user && !it.author.isNullOrEmpty() && it.author !in argusAuthors) || isAgentSent(it) }

  /** Argus sending a prompt for the engineer (a blueprint, an automation); its badge says so, and it isn't someone else. */
  private val argusAuthors = setOf("Argus", "Automation", "Blueprint", "Triage")

  /** Another agent's send_agent_message; it names its sender on its own badge. */
  private fun isAgentSent(message: RemoteMessage): Boolean {
    val source = message.source ?: return false
    return source.tool == "send_agent_message" && (!source.parentAgentId.isNullOrEmpty() || !source.parentLabel.isNullOrEmpty())
  }

  fun day(timestamp: Double, zone: ZoneId): LocalDate = Instant.ofEpochMilli(timestamp.toLong()).atZone(zone).toLocalDate()

  // Labels

  /** "Today", "Yesterday", "Saturday, December 5", or with the year for an earlier year. */
  fun label(day: LocalDate, today: LocalDate, locale: Locale = Locale.getDefault()): String = when {
    day == today -> "Today"
    day == today.minusDays(1) -> "Yesterday"
    day.year == today.year -> DateTimeFormatter.ofPattern(fullPatternWithoutYear(locale), locale).format(day)
    else -> DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withLocale(locale).format(day)
  }

  /**
   * A message's time: the locale's short time ("10:44 PM"); [hour24] overrides the locale's clock
   * when the system has its own 12/24-hour setting (Android).
   */
  fun time(timestamp: Double, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault(), hour24: Boolean? = null): String {
    val formatter = when (hour24) {
      null -> DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(locale)
      true -> DateTimeFormatter.ofPattern("HH:mm", locale)
      false -> DateTimeFormatter.ofPattern("h:mm a", locale)
    }
    return formatter.format(Instant.ofEpochMilli(timestamp.toLong()).atZone(zone))
  }

  /** A time's tooltip: "Saturday, December 5, 2026 at 6:15 AM", in the locale's form. */
  fun fullDateTime(timestamp: Double, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault(), hour24: Boolean? = null): String {
    val at = Instant.ofEpochMilli(timestamp.toLong()).atZone(zone)
    val date = DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withLocale(locale).format(at)
    return "$date at ${time(timestamp, zone, locale, hour24)}"
  }

  /** The locale's full date pattern with the year and the separator before or after it taken out. */
  internal fun fullPatternWithoutYear(locale: Locale): String {
    val full = DateTimeFormatterBuilder.getLocalizedDateTimePattern(FormatStyle.FULL, null, IsoChronology.INSTANCE, locale)
    val stripped = full
      .replace(Regex("[\\s,./-]*\\b[yu]+\\b[年.]?"), "")
      // A literal that only led into the year ("'de' y"): gone with it.
      .replace(Regex("\\s*'[^']*'\\s*$"), "")
      .trim { it.isWhitespace() || it == ',' }
    return stripped.ifEmpty { "EEEE, MMMM d" }
  }
}
