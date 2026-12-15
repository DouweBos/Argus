package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteRunner
import dev.houwert.argus.kit.protocol.generated.RemoteSignalSource
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import dev.houwert.argus.kit.util.Labels

/** The settings pages an automation lists on its overview, and the one-line value each row shows. */
object AutomationSections {
  fun title(section: AutomationSection): String = when (section) {
    AutomationSection.General -> "General"
    AutomationSection.Trigger -> "Trigger"
    AutomationSection.Playbook -> "Playbook"
    AutomationSection.Projects -> "Projects"
    AutomationSection.Sources -> "Sources"
    AutomationSection.Autonomy -> "Autonomy"
    AutomationSection.Model -> "Model"
    AutomationSection.Reporting -> "Reporting"
    AutomationSection.Start -> "Before Each Run"
    AutomationSection.Memory -> "Memory"
  }

  /** Reporting only when it posts somewhere; the run-start page only on a computer that has it. */
  fun visible(detail: RemoteAutomationDetail): List<AutomationSection> = AutomationSection.entries.filter { section ->
    when (section) {
      AutomationSection.Reporting -> detail.reportSlackChannel != null
      AutomationSection.Start -> detail.precheckCommand != null || detail.continueConversation != null
      else -> true
    }
  }

  /** What the overview row says about [section]; null leaves the row with just its title. */
  fun summary(
    section: AutomationSection,
    detail: RemoteAutomationDetail,
    projectNames: Map<String, String> = emptyMap(),
    sources: List<RemoteSignalSource> = emptyList(),
    runners: List<RemoteRunner> = emptyList(),
    memoryCount: Int? = null,
  ): String? = when (section) {
    AutomationSection.General -> null
    AutomationSection.Trigger -> trigger(detail)
    AutomationSection.Playbook -> if (detail.playbook.isBlank()) "Empty" else lineCount(detail.playbook)
    AutomationSection.Projects -> names(detail.repoRoots.map { projectNames[it] ?: it.substringAfterLast('/') })
    AutomationSection.Sources -> names(detail.sourceIds.map { id -> sources.firstOrNull { it.id == id }?.label ?: id })
    AutomationSection.Autonomy -> detail.autonomyRung?.label ?: "Inherit"
    AutomationSection.Model -> model(detail, runners)
    AutomationSection.Reporting -> detail.reportSlackChannel?.let { Labels.slackChannel(it.name) }
    AutomationSection.Start -> start(detail)
    AutomationSection.Memory -> memoryCount?.let { if (it == 0) "None" else "$it" }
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

  private fun model(detail: RemoteAutomationDetail, runners: List<RemoteRunner>): String {
    val runner = detail.runner?.let { id -> runners.firstOrNull { it.id == id } }
    val model = detail.model?.let { id -> runner?.models?.firstOrNull { it.value == id }?.displayName ?: id }
    return model ?: runner?.displayName ?: "Default"
  }

  private fun start(detail: RemoteAutomationDetail): String {
    val precheck = !detail.precheckCommand.isNullOrBlank()
    val continues = detail.continueConversation == true
    return when {
      precheck && continues -> "Precheck, continues"
      precheck -> "Precheck"
      continues -> "Continues"
      else -> "Off"
    }
  }

  private fun lineCount(text: String): String {
    val lines = text.trim().lines().size
    return if (lines == 1) "1 line" else "$lines lines"
  }
}
