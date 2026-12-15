package dev.houwert.argus.core.automations

import dev.houwert.argus.kit.protocol.generated.AutomationCalibration
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

private fun currentMillis() = System.currentTimeMillis().toDouble()

/** The Overview's status line: one state, its words, and its one trailing action. */
data class AutomationStatusLine(val state: State, val text: String, val action: Action?) {
  sealed interface State {
    data class Running(val runId: String, val since: Double) : State
    data class Scheduled(val next: Double) : State
    data object OnTrigger : State
    data object Paused : State
    data class Failed(val runId: String) : State
  }

  sealed interface Action {
    /** Open the running run. */
    data class Open(val runId: String) : Action
    data object TurnOn : Action
    data class OpenRun(val runId: String) : Action
  }

  val isWarning: Boolean get() = state is State.Failed

  companion object {
    /** Running beats paused, paused beats a failed last run, and only then the next time. */
    fun of(
      automation: RemoteAutomation,
      detail: RemoteAutomationDetail?,
      runs: List<RemoteAutomationRun>,
      nowMs: Double = currentMillis(),
      zone: ZoneId = ZoneId.systemDefault(),
    ): AutomationStatusLine {
      val newestFirst = runs.sortedByDescending { it.startedAt }
      val running = newestFirst.firstOrNull { it.isActive }
      if (running != null) {
        return AutomationStatusLine(
          State.Running(running.id, running.startedAt),
          "Running now · ${elapsed(running.startedAt, nowMs)}",
          Action.Open(running.id),
        )
      }
      if (!automation.enabled) return AutomationStatusLine(State.Paused, "Paused", Action.TurnOn)
      val last = newestFirst.firstOrNull { it.status != RemoteAutomationRunStatus.skipped }
      if (last != null && last.status == RemoteAutomationRunStatus.failed) {
        val reason = last.error?.let(RunOutcome::firstLine) ?: "no reason given"
        return AutomationStatusLine(State.Failed(last.id), "Last run failed: $reason", Action.OpenRun(last.id))
      }
      automation.nextRunAt?.let { next ->
        return AutomationStatusLine(State.Scheduled(next), "Next run ${whenText(next, nowMs, zone)}", null)
      }
      return AutomationStatusLine(State.OnTrigger, detail?.let(AutomationSentence::runsWhen) ?: "Runs on its trigger", null)
    }

    /** "3m", "1h 4m": how long a run has been going. */
    fun elapsed(startedAt: Double, nowMs: Double = currentMillis()): String {
      val minutes = maxOf(0, ((nowMs - startedAt) / 60_000).toInt())
      return when {
        minutes < 1 -> "just started"
        minutes < 60 -> "${minutes}m"
        else -> "${minutes / 60}h ${minutes % 60}m"
      }
    }

    /** "today at 9:00", "tomorrow at 9:00", "Thu at 9:00", "Jan 5 at 9:00". */
    fun whenText(
      epochMs: Double,
      nowMs: Double = currentMillis(),
      zone: ZoneId = ZoneId.systemDefault(),
      locale: Locale = Locale.getDefault(),
    ): String {
      val date = Instant.ofEpochMilli(epochMs.toLong()).atZone(zone)
      val today = Instant.ofEpochMilli(nowMs.toLong()).atZone(zone).toLocalDate()
      val time = date.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(locale))
      val day = date.toLocalDate()
      return when {
        day == today -> "today at $time"
        day == today.plusDays(1) -> "tomorrow at $time"
        day.isAfter(today) && day.isBefore(today.plusDays(7)) ->
          "${date.format(DateTimeFormatter.ofPattern("EEE", locale))} at $time"
        else -> "${date.format(DateTimeFormatter.ofPattern("MMM d", locale))} at $time"
      }
    }
  }
}

/** What a run came to, in the run row's words. */
object RunOutcome {
  /** "3 proposals", "Skipped: no new issues", "Failed: the precheck exited with code 1". */
  fun text(run: RemoteAutomationRun): String = when (run.status) {
    RemoteAutomationRunStatus.queued -> "Waiting to start"
    RemoteAutomationRunStatus.running -> "Running"
    RemoteAutomationRunStatus.cancelled -> "Cancelled"
    RemoteAutomationRunStatus.skipped -> "Skipped: " + (run.error?.let(::firstLine)?.let(::withoutSkippedPrefix) ?: "nothing to do")
    RemoteAutomationRunStatus.failed -> "Failed: " + (run.error?.let(::firstLine) ?: "no reason given")
    else -> run.reportPreview?.let(::firstLine) ?: "Finished without a report"
  }

  fun firstLine(text: String): String? = text.lines().map { it.trim() }.firstOrNull { it.isNotEmpty() }

  /** The precheck's reasons start "Skipped — …"; the row says Skipped already. */
  private fun withoutSkippedPrefix(line: String): String {
    for (prefix in listOf("Skipped — ", "Skipped - ", "Skipped: ")) {
      if (line.startsWith(prefix)) return line.removePrefix(prefix).replaceFirstChar { it.lowercase() }
    }
    return line
  }
}

/** The Overview's run strip: the last thirty runs, oldest first, and the line under them. */
data class RunStrip(val bars: List<Bar>, val summary: String) {
  /** [height] is 0..1 of the longest run in the strip; a running run counts up to now. */
  data class Bar(val id: String, val status: RemoteAutomationRunStatus, val height: Double)

  companion object {
    const val LIMIT = 30

    fun of(runs: List<RemoteAutomationRun>, nowMs: Double = currentMillis()): RunStrip {
      val shown = runs.sortedByDescending { it.startedAt }.take(LIMIT).reversed()
      val durations = shown.map { maxOf(0.0, (it.finishedAt ?: nowMs) - it.startedAt) }
      val longest = durations.maxOrNull() ?: 0.0
      val bars = shown.zip(durations).map { (run, duration) ->
        Bar(run.id, run.status, if (longest > 0) maxOf(0.15, duration / longest) else 0.15)
      }
      val counts = mutableListOf<String>()
      for ((status, word) in listOf(
        RemoteAutomationRunStatus.succeeded to "succeeded", RemoteAutomationRunStatus.failed to "failed",
        RemoteAutomationRunStatus.skipped to "skipped", RemoteAutomationRunStatus.cancelled to "cancelled",
        RemoteAutomationRunStatus.running to "running",
      )) {
        val count = shown.count {
          it.status == status || (status == RemoteAutomationRunStatus.running && it.status == RemoteAutomationRunStatus.queued)
        }
        if (count > 0) counts += "$count $word"
      }
      val cost = shown.sumOf { it.costUsd ?: 0.0 }
      if (cost > 0) counts += String.format(Locale.ROOT, "$%.2f", cost)
      return RunStrip(bars, counts.joinToString(" · "))
    }
  }
}

/** Proposed → Kept → Merged, from the calibration the host keeps. */
data class TrackRecordFunnel(
  val proposed: Int,
  val kept: Int,
  val merged: Int,
  /** Newest first, at most three; Show All lists the rest. */
  val dismissals: List<Dismissal>,
  val moreDismissals: Int,
) {
  data class Dismissal(val title: String, val reason: String)

  companion object {
    /** Null until it has proposed something. */
    fun of(calibration: AutomationCalibration?): TrackRecordFunnel? {
      if (calibration == null || calibration.sample <= 0) return null
      return TrackRecordFunnel(
        proposed = calibration.sample.toInt(),
        kept = (calibration.accepted + calibration.autoStarted + calibration.resolved).toInt(),
        merged = calibration.merged.toInt(),
        dismissals = calibration.dismissals.take(3).map { Dismissal(it.title, it.reason) },
        moreDismissals = maxOf(0, calibration.dismissals.size - 3),
      )
    }
  }
}
