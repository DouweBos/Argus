package dev.houwert.argus.core.runnerupdates

import dev.houwert.argus.kit.protocol.generated.RunnerUpdate
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStatus

/** The agent updates card's wording and math, apart from Compose. */
object RunnerUpdatesModel {
  fun title(updates: List<RunnerUpdate>): String {
    val pending = updates.count { it.status != RunnerUpdateStatus.updated }
    return when (pending) {
      0 -> "Agents updated"
      1 -> "1 agent update"
      else -> "$pending agent updates"
    }
  }

  fun version(raw: String): String = if (raw.startsWith("v")) raw else "v$raw"

  /** Rows an Update button would act on: offered or failed, not already running. */
  fun updatable(updates: List<RunnerUpdate>): List<RunnerUpdate> =
    updates.filter { it.status == RunnerUpdateStatus.available || it.status == RunnerUpdateStatus.failed }

  /** Through the current step, so the bar moves as soon as it starts. */
  fun progress(update: RunnerUpdate): Float =
    ((update.stepIndex + 1).toFloat() / update.stepCount.coerceAtLeast(1)).coerceIn(0f, 1f)

  fun elapsed(startedAt: Double?, now: Long): String? {
    if (startedAt == null) return null
    val seconds = ((now - startedAt) / 1000).toLong().coerceAtLeast(0)
    val text = if (seconds < 60) "${seconds}s" else "${seconds / 60}m ${seconds % 60}s"
    return "$text so far"
  }

  /** Live agents keep the version they started with. */
  fun runningWarning(update: RunnerUpdate): String? {
    val count = update.runningAgents
    if (count <= 0 || update.status == RunnerUpdateStatus.failed) return null
    val old = version(update.installedVersion)
    return if (count == 1L) "1 running agent keeps $old until it restarts." else "$count running agents keep $old until they restart."
  }
}
