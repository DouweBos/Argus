package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.support.decode
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailure
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailureKind
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TeammatesOverviewTest {
  private val utc = ZoneId.of("UTC")
  // Tue 10 Nov 2026, 08:00 UTC.
  private val now = Instant.parse("2026-11-10T08:00:00Z")
  private val nineToday = Instant.parse("2026-11-10T09:00:00Z").toEpochMilli().toDouble()
  private val nineTomorrow = Instant.parse("2026-11-11T09:00:00Z").toEpochMilli().toDouble()

  private val summary = decode(
    TeammateSummary.serializer(),
    """{"teammate":{"id":"t","name":"Ci Fixer","handle":"ci","tagline":"Fixes CI","color":"blue",
      "avatar":{"kind":"initials"},"enabled":true,"scope":{"repo_roots":[]},"source_ids":[],
      "guardrails":{"confidence_threshold":0.7,"max_concurrent_sessions":1,"max_files_changed":10,
      "max_cost_usd_per_run":1,"max_run_minutes":30,"path_denylist":[],"require_clean_ci":false,
      "retry_other_accounts":false,"push_to_existing_branches":false},"created_at":0,"updated_at":0},
      "duty_count":3,"has_unread_report":false}""",
  )

  private fun teammate(id: String, working: Boolean = false, unread: Boolean = false, enabled: Boolean = true) =
    summary.copy(teammate = summary.teammate.copy(id = id, enabled = enabled), working = working, hasUnreadReport = unread)

  private fun thread(title: String, surface: TeammateThreadSurface = TeammateThreadSurface.direct, failure: TeammateThreadFailure? = null) =
    TeammateThread("th", "t", surface, title, "a", 0.0, 5.0, archived = false, failure = failure)

  private fun automation(
    id: String,
    teammateId: String? = null,
    next: Double? = null,
    last: Double? = null,
    enabled: Boolean = true,
    kind: RemoteAutomationTriggerKind = RemoteAutomationTriggerKind.schedule,
  ) = RemoteAutomation(
    id = id, name = id, description = "", enabled = enabled, triggerKind = kind, projects = emptyList(),
    lastRunAt = last, nextRunAt = next, running = false, teammateId = teammateId,
  )

  private fun footer(s: TeammateSummary, automations: List<RemoteAutomation>) =
    TeammatesOverview.footer(s, automations, now, utc, Locale.US).replace(' ', ' ')

  private fun strip(s: List<TeammateSummary>, automations: List<RemoteAutomation>) =
    TeammatesOverview.nowParts(s, automations, now, utc, Locale.US).map { it.kind to it.label.replace(' ', ' ') }

  @Test
  fun lastLineSaysWhichDutyIsRunning() {
    val working = summary.copy(working = true, workingDuty = "Nightly triage", latestThread = thread("Old chat"))
    assertEquals("Working on Nightly triage", TeammatesOverview.lastLineText(TeammatesOverview.lastLine(working)))
    assertEquals("Working on a duty", TeammatesOverview.lastLineText(TeammatesOverview.lastLine(working.copy(workingDuty = null))))
  }

  @Test
  fun lastLineShowsAFailedTurnThenTheConversation() {
    val failure = TeammateThreadFailure(TeammateThreadFailureKind.crashed, "The agent quit.", 1.0)
    assertEquals(
      "Couldn't finish: The agent quit.",
      TeammatesOverview.lastLineText(TeammatesOverview.lastLine(summary.copy(latestThread = thread("Fix it", failure = failure)))),
    )
    val slack = TeammatesOverview.lastLine(summary.copy(latestThread = thread("Deploy failed on main", TeammateThreadSurface.slack)))
    assertEquals(TeammateLastLine.Message("Deploy failed on main", TeammateThreadSurface.slack), slack)
    val replied = summary.copy(latestThread = thread("Follow these").copy(lastMessage = "Following #details now"))
    assertEquals(TeammateLastLine.Message("Following #details now", TeammateThreadSurface.direct), TeammatesOverview.lastLine(replied))
  }

  @Test
  fun lastLineIsHiddenBehindATaglineAndSaysSoWithout() {
    assertEquals(TeammateLastLine.None, TeammatesOverview.lastLine(summary))
    val bare = summary.copy(teammate = summary.teammate.copy(tagline = ""))
    assertEquals("No conversations yet", TeammatesOverview.lastLineText(TeammatesOverview.lastLine(bare)))
  }

  @Test
  fun footerSaysWhenItsNextDutyRuns() {
    val duties = listOf(
      automation("a", "t", next = nineTomorrow),
      automation("b", "t", next = nineToday, enabled = false),
      automation("c", "other", next = nineToday),
    )
    assertEquals("3 duties · next Wed at 9:00 AM", footer(summary, duties))
    assertEquals("3 duties · next 9:00 AM", footer(summary, duties + automation("d", "t", next = nineToday)))
  }

  @Test
  fun footerCoversTriggersNoDutiesAndPaused() {
    val triggered = listOf(automation("a", "t", kind = RemoteAutomationTriggerKind.signal))
    assertEquals("3 duties · on a trigger", footer(summary, triggered))
    assertEquals("No duties", footer(summary.copy(dutyCount = 0.0), triggered))
    assertEquals("1 duty · paused", footer(teammate("t", enabled = false).copy(dutyCount = 1.0), triggered))
  }

  @Test
  fun nowStripCountsWorkReportsAndTheNextDuty() {
    val team = listOf(teammate("a", working = true), teammate("b", unread = true), teammate("c", working = true, unread = true))
    val duties = listOf(automation("x", "b", next = nineTomorrow), automation("y", "a", next = nineToday))
    assertEquals(
      listOf(
        NowPart.Kind.Working to "2 working now",
        NowPart.Kind.Reports to "2 new reports",
        NowPart.Kind.Upcoming to "next duty at 9:00 AM",
      ),
      strip(team, duties),
    )
    assertEquals("a", TeammatesOverview.firstWorking(team)?.teammate?.id)
  }

  @Test
  fun nowStripIsEmptyWhenNothingIsWorkingUnreadOrScheduled() {
    val quiet = listOf(teammate("a"), teammate("b"))
    assertTrue(strip(quiet, listOf(automation("x", "a", kind = RemoteAutomationTriggerKind.signal))).isEmpty())
    // A paused teammate's duties don't count as upcoming.
    assertTrue(strip(listOf(teammate("a", enabled = false)), listOf(automation("x", "a", next = nineToday))).isEmpty())
  }

  @Test
  fun backgroundRowsRunSoonestFirstAndSkipDuties() {
    val rows = TeammatesOverview.background(
      listOf(
        automation("later", next = nineTomorrow),
        automation("duty", "t", next = nineToday),
        automation("ranRecently", last = 50.0),
        automation("soon", next = nineToday),
        automation("pausedButScheduled", next = 1.0, enabled = false, last = 10.0),
      ),
    )
    assertEquals(listOf("soon", "later", "ranRecently", "pausedButScheduled"), rows.map { it.id })
  }

  @Test
  fun backgroundTimeIsTheNextRunElseTheLastOne() {
    val nowMillis = now.toEpochMilli().toDouble()
    assertEquals("in 1h", TeammatesOverview.backgroundTime(automation("a", next = nineToday), nowMillis))
    assertEquals("2h ago", TeammatesOverview.backgroundTime(automation("a", last = nowMillis - 2 * 3_600_000), nowMillis))
  }

  @Test
  fun gridIsOneColumnOnAPhoneAndUpToThreeOnAWideWindow() {
    assertEquals(1, TeammatesOverview.columns(412f, 388f))
    assertEquals(1, TeammatesOverview.columns(700f, 600f))
    assertEquals(2, TeammatesOverview.columns(800f, 776f))
    assertEquals(3, TeammatesOverview.columns(1400f, 1016f))
  }
}
