package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import dev.houwert.argus.kit.util.Labels

/** An automation's five settings pages: their titles, the value each row shows, and whether a draft changed or broke one. */
object AutomationSections {
  fun title(section: AutomationSection): String = when (section) {
    AutomationSection.Instructions -> "Instructions"
    AutomationSection.Schedule -> "Schedule"
    AutomationSection.Scope -> "Scope"
    AutomationSection.Behaviour -> "Behaviour"
    AutomationSection.Memory -> "Memory"
  }

  /** Schedule's Before Each Run group, only on a computer that has it. */
  fun showsBeforeEachRun(detail: RemoteAutomationDetail): Boolean =
    detail.precheckCommand != null || detail.continueConversation != null

  /** Behaviour's Reporting group, only when it posts somewhere. */
  fun showsReporting(detail: RemoteAutomationDetail): Boolean = detail.reportSlackChannel != null

  /** What the page's row says it is set to now; null while Memory's count isn't known. */
  fun summary(
    section: AutomationSection,
    detail: RemoteAutomationDetail,
    projectNames: Map<String, String> = emptyMap(),
    memoryCount: Int? = null,
  ): String? = when (section) {
    AutomationSection.Instructions -> firstLine(detail.playbook) ?: "Empty"
    AutomationSection.Schedule -> trigger(detail)
    AutomationSection.Scope -> names(detail.repoRoots.map { projectNames[it] ?: it.trimEnd('/').substringAfterLast('/') })
    AutomationSection.Behaviour -> detail.autonomyRung?.label ?: "Inherit"
    AutomationSection.Memory -> memoryCount?.let { if (it == 1) "1 memory" else "$it memories" }
  }

  /** The page holds an edit not yet saved. Memory saves each memory on its own, so never. */
  fun changed(section: AutomationSection, saved: RemoteAutomationDetail?, draft: RemoteAutomationDetail?): Boolean =
    saved != null && draft != null && fields(section, saved) != fields(section, draft)

  /** The page can't be saved as it is: an empty name or playbook, or no valid trigger. */
  fun invalid(section: AutomationSection, draft: RemoteAutomationDetail): Boolean = when (section) {
    AutomationSection.Instructions -> draft.name.isBlank() || draft.playbook.isBlank()
    AutomationSection.Schedule -> !draft.hasValidTrigger
    else -> false
  }

  private fun fields(section: AutomationSection, d: RemoteAutomationDetail): List<Any?> = when (section) {
    AutomationSection.Instructions -> listOf(d.name, d.description, d.playbook, d.extraInstructions)
    AutomationSection.Schedule -> listOf(d.triggerKind, d.precheckCommand, d.precheckTimeoutSeconds, d.continueConversation) +
      triggerFields(d)
    AutomationSection.Scope -> listOf(d.repoRoots, d.sourceIds)
    AutomationSection.Behaviour -> listOf(d.autonomy, d.guardrails, d.model, d.runner, d.claudeAccountId, d.reportSlackChannel)
    AutomationSection.Memory -> emptyList()
  }

  /** Only what the chosen trigger saves, so picking another kind and back leaves the page unchanged. */
  private fun triggerFields(d: RemoteAutomationDetail): List<Any?> = when (d.triggerKind) {
    RemoteAutomationTriggerKind.schedule -> listOf(d.cron, d.timezone, d.catchUp)
    RemoteAutomationTriggerKind.once -> listOf(d.runAt, d.timezone, d.catchUp)
    RemoteAutomationTriggerKind.signal -> listOf(d.signal)
    RemoteAutomationTriggerKind.webhook -> listOf(d.webhook?.fire, d.webhook?.maxRunsPerHour)
    RemoteAutomationTriggerKind.slack -> listOf(d.slackChannel, d.slackMatch, d.slackText)
    else -> emptyList()
  }

  fun trigger(detail: RemoteAutomationDetail): String = when (detail.triggerKind) {
    RemoteAutomationTriggerKind.once -> detail.runAt?.let { Labels.onceLabel(it, detail.timezone) } ?: "Once"
    RemoteAutomationTriggerKind.schedule -> detail.cron?.let { Labels.cronLabel(it, detail.timezone) } ?: "Scheduled"
    RemoteAutomationTriggerKind.signal -> detail.signal?.takeIf { it.fire == RemoteSignalTriggerFire.daily }?.dailyAt
      ?.let { "On events, daily at $it" } ?: "On events"
    RemoteAutomationTriggerKind.webhook -> "On webhook"
    RemoteAutomationTriggerKind.slack -> detail.slackChannel?.let { "Slack, ${Labels.slackChannel(it.name)}" } ?: "Slack"
    else -> "Manual"
  }

  /** "argus, peacock" or "argus, peacock +3"; "None" when empty. */
  fun names(names: List<String>, shown: Int = 2): String = when {
    names.isEmpty() -> "None"
    names.size <= shown -> names.joinToString(", ")
    else -> names.take(shown).joinToString(", ") + " +${names.size - shown}"
  }

  /** The first line with words in it, without markdown heading marks. */
  fun firstLine(text: String): String? = text.lines().map { it.trim { c -> c in "#>-* \t" } }.firstOrNull { it.isNotEmpty() }
}
