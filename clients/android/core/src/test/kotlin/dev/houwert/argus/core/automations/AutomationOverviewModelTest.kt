package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalEventKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import java.time.ZoneOffset
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The Apple `AutomationOverviewModelTests`, so the strings match across platforms. */
class AutomationOverviewModelTest {
  private val nowMs = 1_800_000_000_000.0

  private fun run(id: String, status: String, minutesAgo: Double, error: String? = null, report: String? = null, cost: Double? = null): RemoteAutomationRun {
    val started = nowMs - minutesAgo * 60_000
    return RemoteAutomationRun(
      id = id, automationId = "a1", automationName = "A", isQuick = false, status = RemoteAutomationRunStatus(status),
      triggerReason = "manual", startedAt = started, finishedAt = if (status == "running") null else started + 120_000,
      costUsd = cost, error = error, unreadReport = false, reportPreview = report,
    )
  }

  private fun automation(enabled: Boolean = true, next: Double? = null) = RemoteAutomation(
    id = "a1", name = "A", description = "", enabled = enabled, triggerKind = RemoteAutomationTriggerKind.schedule,
    projects = emptyList(), running = false, nextRunAt = next,
  )

  @Test
  fun sentenceLinksEachSettingToItsPage() {
    val detail = newAutomationDetail(
      name = "Triage", playbook = "p", cron = "0 9 * * 1-5", timezone = null,
      repoRoots = listOf("/w/Argus", "/w/conductor"), sourceIds = listOf("github"),
    ).withAutonomy(Autonomy.Propose)
    val sentence = AutomationSentence.of(detail, sourceLabel = { "GitHub issues" })
    assertEquals("At 9:00 on weekdays, in Argus and conductor, reads GitHub issues and proposes what's worth doing.", sentence.text)
    assertEquals(
      listOf(AutomationSection.Schedule, AutomationSection.Scope, AutomationSection.Scope, AutomationSection.Behaviour),
      sentence.parts.mapNotNull { it.page },
    )
    assertEquals(
      "Its first run will read GitHub issues in Argus and conductor and propose what's worth doing.",
      AutomationSentence.of(detail, AutomationSentence.Tense.FirstRun, sourceLabel = { "GitHub issues" }).text,
    )
  }

  @Test
  fun signalTriggersReadAsWhenClauses() {
    val detail = newAutomationDetail(triggerKind = RemoteAutomationTriggerKind.signal)
      .copy(signal = defaultSignalTrigger.copy(on = listOf(RemoteSignalEventKind.assigned)))
    assertEquals("Runs when an issue is assigned to you", AutomationSentence.runsWhen(detail))
    assertEquals("or wait until an issue is assigned to you", AutomationSentence.waitFor(detail))
    assertTrue(AutomationSentence.of(detail).text.startsWith("When an issue is assigned to you, with no project, follows its playbook"))
  }

  @Test
  fun dailySignalTriggersReadAsATimeAfterFollowedEvents() {
    val detail = newAutomationDetail(triggerKind = RemoteAutomationTriggerKind.signal).copy(
      signal = defaultSignalTrigger.copy(
        on = listOf(RemoteSignalEventKind.threadReply, RemoteSignalEventKind.prComment),
        fire = RemoteSignalTriggerFire.daily, dailyAt = "09:00",
      ),
    )
    assertEquals(
      "At 9:00 every day, after a followed thread gets a reply or a followed pull request gets a comment",
      AutomationSentence.trigger(detail),
    )
    assertEquals("or wait for its first scheduled run", AutomationSentence.waitFor(detail))
  }

  @Test
  fun cronReadsAsAPhrase() {
    val cases = mapOf(
      "*/15 * * * *" to "Every 15 minutes", "0 9 * * *" to "At 9:00 every day", "30 14 * * 1" to "At 14:30 on Mondays",
      "0 8 3 * *" to "At 8:00 on the 3rd of each month",
    )
    for ((cron, phrase) in cases) assertEquals(phrase, AutomationSentence.cronPhrase(cron, null), cron)
  }

  @Test
  fun statusLinePrefersRunningThenPausedThenFailed() {
    val failed = run("f", "failed", 60.0, error = "Out of credits\nmore")
    val running = run("r", "running", 3.0)
    val on = automation(next = nowMs + 3_600_000)
    assertEquals("Running now · 3m", AutomationStatusLine.of(on, null, listOf(failed, running), nowMs).text)
    assertEquals(AutomationStatusLine.Action.TurnOn, AutomationStatusLine.of(automation(enabled = false), null, listOf(failed), nowMs).action)
    val line = AutomationStatusLine.of(on, null, listOf(failed), nowMs)
    assertEquals("Last run failed: Out of credits", line.text)
    assertEquals(AutomationStatusLine.Action.OpenRun("f"), line.action)
    assertTrue(AutomationStatusLine.of(on, null, emptyList(), nowMs, ZoneOffset.UTC).text.startsWith("Next run today at"))
  }

  @Test
  fun stripKeepsTheLastThirtyOldestFirst() {
    val runs = (0 until 32).map { run("r$it", "succeeded", (it + 1) * 60.0, cost = 0.5) } + run("s", "skipped", 0.5)
    val strip = RunStrip.of(runs, nowMs)
    assertEquals(30, strip.bars.size)
    assertEquals("s", strip.bars.last().id)
    assertEquals("29 succeeded · 1 skipped · $14.50", strip.summary)
  }

  @Test
  fun outcomeReadsTheReportOrTheReason() {
    val skipped = run("s", "skipped", 1.0, error = "Skipped — the precheck exited with code 1.\nNo issues")
    assertEquals("Skipped: the precheck exited with code 1.", RunOutcome.text(skipped))
    assertEquals("3 proposals", RunOutcome.text(run("d", "succeeded", 1.0, report = "3 proposals")))
  }

  @Test
  fun oldSegmentsStillParse() {
    assertEquals(AutomationSection.Behaviour, AutomationSection.fromSegment("model"))
    assertEquals(null, AutomationSection.fromSegment("nope"))
  }
}
