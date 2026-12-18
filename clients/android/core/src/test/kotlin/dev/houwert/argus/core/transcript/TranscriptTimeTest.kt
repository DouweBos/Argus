package dev.houwert.argus.core.transcript

import dev.houwert.argus.core.transcript.TranscriptTime.Item
import dev.houwert.argus.core.transcript.TranscriptTime.Mark
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.RemoteMessageSource
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// Same cases as client-core's transcriptTime.test.ts and ArgusCore's TranscriptTimeTests (plan/transcript-time.md).
class TranscriptTimeTest {
  private val zone = ZoneId.of("Europe/Amsterdam")
  private val locale = Locale.US

  private fun at(year: Int, month: Int, day: Int, hour: Int, minute: Int): Double =
    ZonedDateTime.of(year, month, day, hour, minute, 0, 0, zone).toInstant().toEpochMilli().toDouble()

  private fun agent(id: String, ts: Double?) = Item.Message(id, "agent", ts)
  private fun user(id: String, ts: Double?) = Item.Message(id, "user:", ts)

  private fun marks(vararg items: Item) = TranscriptTime.marks(items.toList(), zone)

  @Test fun dividerBeforeTheFirstMessageOfEachDayOnly() {
    val m = marks(
      user("a", at(2026, 12, 13, 9, 0)),
      agent("b", at(2026, 12, 13, 9, 1)),
      user("c", at(2026, 12, 14, 8, 0)),
      agent("d", at(2026, 12, 14, 8, 1)),
    )
    assertEquals(LocalDate.of(2026, 12, 13), m["a"]?.day)
    assertEquals(null, m["b"]?.day)
    assertEquals(LocalDate.of(2026, 12, 14), m["c"]?.day)
    assertEquals(null, m["d"]?.day)
  }

  @Test fun replyThreeMinutesLaterHasNoHeader() {
    val m = marks(agent("a", at(2026, 12, 14, 10, 0)), agent("b", at(2026, 12, 14, 10, 3)))
    assertTrue(m.getValue("a").header)
    assertEquals(Mark(), m["b"])
  }

  @Test fun replyFiveMinutesOrMoreLaterStartsARun() {
    val m = marks(agent("a", at(2026, 12, 14, 10, 0)), agent("b", at(2026, 12, 14, 10, 5)))
    assertTrue(m.getValue("b").header)
  }

  @Test fun differentSenderWithinAMinuteStartsARun() {
    val m = marks(user("a", at(2026, 12, 14, 10, 0)), agent("b", at(2026, 12, 14, 10, 0) + 30_000))
    assertTrue(m.getValue("b").header)
  }

  @Test fun undatedMessageJoinsTheRunBeforeIt() {
    val m = marks(
      agent("a", at(2026, 12, 14, 10, 0)),
      agent("b", null),
      agent("c", at(2026, 12, 14, 10, 4)),
    )
    assertEquals(Mark(), m["b"])
    assertEquals(Mark(), m["c"])
  }

  @Test fun activityDoesNotEndARun() {
    val m = marks(agent("a", at(2026, 12, 14, 10, 0)), Item.Activity, agent("b", at(2026, 12, 14, 10, 2)))
    assertEquals(Mark(), m["b"])
  }

  @Test fun dayDividerEndsARun() {
    val m = marks(agent("a", at(2026, 12, 13, 23, 59)), agent("b", at(2026, 12, 14, 0, 0)))
    assertEquals(Mark(LocalDate.of(2026, 12, 14), header = true), m["b"])
  }

  @Test fun markerStartsADayButNeverARun() {
    val m = marks(
      agent("a", at(2026, 12, 13, 23, 58)),
      Item.Marker("run", at(2026, 12, 14, 0, 1)),
      agent("b", at(2026, 12, 14, 0, 2)),
    )
    assertEquals(Mark(LocalDate.of(2026, 12, 14)), m["run"])
    assertEquals(Mark(header = true), m["b"])
  }

  @Test fun labels() {
    val today = LocalDate.of(2026, 12, 14)
    assertEquals("Today", TranscriptTime.label(today, today, locale))
    assertEquals("Yesterday", TranscriptTime.label(LocalDate.of(2026, 12, 13), today, locale))
    assertEquals("Saturday, December 5", TranscriptTime.label(LocalDate.of(2026, 12, 5), today, locale))
    assertEquals("Wednesday, October 22, 2025", TranscriptTime.label(LocalDate.of(2025, 10, 22), today, locale))
  }

  @Test fun labelRollsOverAtMidnight() {
    val day = TranscriptTime.day(at(2026, 12, 14, 22, 44), zone)
    assertEquals("Today", TranscriptTime.label(day, LocalDate.of(2026, 12, 14), locale))
    assertEquals("Yesterday", TranscriptTime.label(day, LocalDate.of(2026, 12, 15), locale))
  }

  @Test fun timesFollowTheClock() {
    val ts = at(2026, 12, 5, 22, 44)
    assertEquals("10:44 PM", TranscriptTime.time(ts, zone, locale).replace(' ', ' '))
    assertEquals("22:44", TranscriptTime.time(ts, zone, locale, hour24 = true))
    assertEquals(
      "Saturday, December 5, 2026 at 10:44 PM",
      TranscriptTime.fullDateTime(ts, zone, locale).replace(' ', ' '),
    )
  }

  @Test fun messagesMapToTimelineItems() {
    assertEquals(Item.Message("a", "user:", 1.0), TranscriptTime.item(textMessage("a", RemoteMessageRole.user, listOf("hi"), 1.0)))
    assertEquals(Item.Activity, TranscriptTime.item(textMessage("b", timestamp = 1.0)))
    assertEquals(Item.Marker("c", 1.0), TranscriptTime.item(textMessage("c", RemoteMessageRole.user, listOf("hi"), 1.0), isThreadAnchor = true))
  }

  @Test fun namesHiddenWithOnlyEngineerAndAgent() {
    val spawn = textMessage("c", RemoteMessageRole.system, listOf("go"), 3.0)
      .copy(source = RemoteMessageSource("mcp", "spawn_agent", parentAgentId = "p"))
    assertFalse(TranscriptTime.hasThirdParty(listOf(textMessage("a", RemoteMessageRole.user, listOf("yo"), 1.0), textMessage("b", text = listOf("hi"), timestamp = 2.0), spawn)))
  }

  @Test fun namesShownOnceAGuestOrAgentWrites() {
    val reply = textMessage("a", text = listOf("hi"), timestamp = 1.0)
    val guest = textMessage("b", RemoteMessageRole.user, listOf("yo"), 2.0).copy(author = "Sam")
    val agent = textMessage("c", RemoteMessageRole.system, listOf("go"), 3.0)
      .copy(source = RemoteMessageSource("mcp", "send_agent_message", parentLabel = "Fix login"))
    assertTrue(TranscriptTime.hasThirdParty(listOf(reply, guest)))
    assertTrue(TranscriptTime.hasThirdParty(listOf(reply, agent)))
  }

  @Test fun namesHiddenForArgusOwnPrompts() {
    val reply = textMessage("a", text = listOf("hi"), timestamp = 1.0)
    val blueprint = textMessage("b", RemoteMessageRole.user, listOf("build"), 2.0).copy(author = "Blueprint")
    val automation = textMessage("c", RemoteMessageRole.user, listOf("run"), 3.0).copy(author = "Automation")
    assertFalse(TranscriptTime.hasThirdParty(listOf(blueprint, reply, automation)))
  }
}
