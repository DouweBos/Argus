package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.AutomationSentence
import dev.houwert.argus.core.automations.AutomationStatusLine
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.automations.RunStrip
import dev.houwert.argus.core.automations.TrackRecordFunnel
import dev.houwert.argus.core.automations.defaultSignalTrigger
import dev.houwert.argus.core.automations.newAutomationDetail
import dev.houwert.argus.core.automations.withAutonomy
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.AutomationCalibration
import dev.houwert.argus.kit.protocol.generated.AutomationCalibrationDismissalsItem
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationMemory
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationMemoryType
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalEventKind
import dev.houwert.argus.ui.automations.AutomationFirstRunCard
import dev.houwert.argus.ui.automations.AutomationMemoryPreview
import dev.houwert.argus.ui.automations.AutomationOverviewHeader
import dev.houwert.argus.ui.automations.AutomationRunRow
import dev.houwert.argus.ui.automations.AutomationRunStrip
import dev.houwert.argus.ui.automations.AutomationRunsSection
import dev.houwert.argus.ui.automations.AutomationSettingsRows
import dev.houwert.argus.ui.automations.AutomationStatusRow
import dev.houwert.argus.ui.automations.AutomationTrackRecordFunnel
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.icons.Icon

private val now = System.currentTimeMillis().toDouble()
private const val MINUTE = 60_000.0
private val names = mapOf("/Users/me/Work/Argus" to "Argus", "/Users/me/Work/conductor" to "conductor")

private val triage = newAutomationDetail(
  name = "Issue triage", playbook = "# Triage\n\nRead new GitHub issues and propose what's worth picking up.",
  repoRoots = names.keys.toList(), sourceIds = listOf("github"), timezone = null,
).copy(id = "triage").withAutonomy(Autonomy.Propose)

private val prReview = newAutomationDetail(
  name = "Pull request review", playbook = "Review every pull request you're asked to.", triggerKind = RemoteAutomationTriggerKind.signal,
  repoRoots = listOf("/Users/me/Work/Argus"), sourceIds = listOf("github"),
).copy(id = "pr-review", signal = defaultSignalTrigger.copy(on = listOf(RemoteSignalEventKind.reviewRequested))).withAutonomy(Autonomy.Draft)

private fun automation(detail: dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail, enabled: Boolean = true, next: Double? = null) =
  RemoteAutomation(
    id = detail.id, name = detail.name, description = "", enabled = enabled, triggerKind = detail.triggerKind, cron = detail.cron,
    projects = names.values.toList(), running = false, nextRunAt = next,
  )

private fun run(i: Int, status: RemoteAutomationRunStatus, minutes: Double, label: String = "Scheduled", item: String? = null, error: String? = null, report: String? = null) =
  RemoteAutomationRun(
    id = "r$i", automationId = "triage", automationName = "Issue triage", isQuick = false, status = status, triggerReason = "schedule",
    triggerLabel = label, triggerItem = item, startedAt = now - (i * 24 * 60 + 30) * MINUTE,
    finishedAt = if (status == RemoteAutomationRunStatus.running) null else now - (i * 24 * 60 + 30 - minutes) * MINUTE,
    costUsd = if (status == RemoteAutomationRunStatus.skipped) null else 0.2 + minutes / 40, error = error, unreadReport = false,
    reportPreview = report,
  )

/** Thirty runs a day apart: one running now, two failed, two skipped, one cancelled, the rest done. */
private val runs: List<RemoteAutomationRun> = (0 until 30).map { i ->
  when (i) {
    0 -> run(0, RemoteAutomationRunStatus.running, 0.0, label = "Run Now").copy(startedAt = now - 3 * MINUTE)
    3 -> run(3, RemoteAutomationRunStatus.failed, 2.0, error = "gh exited with code 1: rate limited")
    11 -> run(11, RemoteAutomationRunStatus.failed, 1.0, error = "Out of credits")
    5, 17 -> run(i, RemoteAutomationRunStatus.skipped, 0.2, error = "Skipped — no new issues since the last run")
    8 -> run(8, RemoteAutomationRunStatus.cancelled, 4.0, label = "Run Now")
    2 -> run(2, RemoteAutomationRunStatus.succeeded, 9.0, label = "Assigned", item = "houwert/argus#412", report = "Drafted a fix for the flaky sync test")
    else -> run(i, RemoteAutomationRunStatus.succeeded, 3.0 + (i * 7) % 11, report = "${1 + i % 4} proposals")
  }
}

private val calibration = AutomationCalibration(
  automationId = "triage", sample = 14.0, accepted = 6.0, autoStarted = 2.0, dismissed = 5.0, pending = 1.0, resolved = 0.0,
  superseded = 0.0, withdrawn = 0.0, merged = 5.0, abandoned = 1.0, reverted = 0.0, acceptanceRate = 0.57,
  dismissals = listOf(
    AutomationCalibrationDismissalsItem("Bump the Gradle wrapper", "Already planned for next sprint"),
    AutomationCalibrationDismissalsItem("Rename SessionStore", "Not worth the churn"),
    AutomationCalibrationDismissalsItem("Split the settings window", "Out of scope"),
    AutomationCalibrationDismissalsItem("Add a dark app icon", "Design owns this"),
  ),
  acceptedNotes = emptyList(),
)

private val memories = listOf(
  RemoteAutomationMemory("labels", "Issues labelled needs-design go to the design board", RemoteAutomationMemoryType("feedback"), "", now - 60 * MINUTE),
  RemoteAutomationMemory("ci", "The sync test is flaky on Linux runners", RemoteAutomationMemoryType("project"), "", now - 600 * MINUTE),
  RemoteAutomationMemory("owner", "Douwe owns everything under clients/apple", RemoteAutomationMemoryType("user"), "", now - 6000 * MINUTE),
  RemoteAutomationMemory("style", "Keep proposals under five bullet points", RemoteAutomationMemoryType("feedback"), "", now - 9000 * MINUTE),
)

/** The Overview as the phone shows it, in its states: has runs, failed, never run, not found. */
@Composable
internal fun AutomationOverviewGalleryStories() {
  Story("Automation overview") {
    Overview {
      AutomationOverviewHeader(triage.name, AutomationSentence.of(triage, projectName = { names[it] ?: it }, sourceLabel = { "GitHub issues" }), onLink = {})
      AutomationStatusRow(AutomationStatusLine.of(automation(triage), triage, runs), onAction = {})
      AutomationRunStrip(RunStrip.of(runs), runs) {}
      TrackRecordFunnel.of(calibration)?.let { funnel ->
        AutomationTrackRecordFunnel(funnel, calibration.dismissals.map { TrackRecordFunnel.Dismissal(it.title, it.reason) }) {}
      }
      AutomationMemoryPreview(memories) {}
      AutomationRunsSection(runs.take(8), hasControl = true, onOpen = {}, onCancel = {}, onDelete = {})
      val edited = triage.copy(name = "", sourceIds = emptyList())
      AutomationSettingsRows(
        summary = { AutomationSections.summary(it, edited, names, memories.size) }, canOpen = { true }, onOpen = {},
        changed = { AutomationSections.changed(it, triage, edited) }, invalid = { AutomationSections.invalid(it, edited) },
      )
    }
  }
  Story("Automation overview, last run failed") {
    val failed = runs.drop(3)
    Overview {
      AutomationStatusRow(AutomationStatusLine.of(automation(triage, next = now + 600 * MINUTE), triage, failed), onAction = {})
      AutomationStatusRow(AutomationStatusLine.of(automation(triage, enabled = false), triage, failed), onAction = {})
      AutomationStatusRow(AutomationStatusLine.of(automation(triage, next = now + 600 * MINUTE), triage, failed.drop(1)), onAction = {})
    }
  }
  Story("Automation overview, never run") {
    Overview {
      AutomationOverviewHeader(prReview.name, AutomationSentence.of(prReview, projectName = { names[it] ?: it }, sourceLabel = { "GitHub pull requests" }), onLink = {})
      AutomationStatusRow(AutomationStatusLine.of(automation(prReview), prReview, emptyList()), onAction = {})
      AutomationFirstRunCard(
        AutomationSentence.of(prReview, AutomationSentence.Tense.FirstRun, projectName = { names[it] ?: it }, sourceLabel = { "GitHub pull requests" }).text,
        AutomationSentence.waitFor(prReview), canRun = true, starting = false,
      ) {}
      AutomationSettingsRows(summary = { AutomationSections.summary(it, prReview, names, 0) }, canOpen = { it == AutomationSection.Memory }, onOpen = {})
    }
  }
  Story("Automation overview, not found") {
    Box(Modifier.fillMaxWidth().height(320.dp)) {
      EmptyState(Icon.automations, "Automation not found", body = "It may have been deleted on the computer.") {
        Btn("Back to Teammates", hugs = true) {}
      }
    }
  }
  Story("Automation run rows") {
    SettingsGroup {
      AutomationRunRow(runs[0], onClick = {}, onCancel = {})
      for (i in listOf(2, 3, 5, 8, 9)) AutomationRunRow(runs[i], onClick = {}, onDelete = {})
    }
  }
}

@Composable
private fun Overview(content: @Composable () -> Unit) {
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(24.dp)) { content() }
}
