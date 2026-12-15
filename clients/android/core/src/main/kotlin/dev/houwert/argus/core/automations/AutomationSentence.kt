package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalEventKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import dev.houwert.argus.kit.util.Labels

/**
 * The Overview header's one sentence of what an automation does, built from its settings.
 * The trigger, projects, sources and autonomy link to their page.
 */
data class AutomationSentence(val parts: List<Part>) {
  /** [page] is the settings page this part opens; null for the words between them. */
  data class Part(val text: String, val page: AutomationSection? = null)

  enum class Tense {
    /** "At 9:00 on weekdays, in Argus, reads GitHub issues and proposes what's worth doing." */
    Present,

    /** "Its first run will read GitHub issues in Argus and propose what's worth doing." */
    FirstRun,
  }

  val text: String get() = parts.joinToString("") { it.text }

  companion object {
    fun of(
      detail: RemoteAutomationDetail,
      tense: Tense = Tense.Present,
      projectName: (String) -> String = { it.trimEnd('/').substringAfterLast('/') },
      sourceLabel: (String) -> String = { it },
    ): AutomationSentence {
      val base = tense == Tense.FirstRun
      val projects = projects(detail.repoRoots.map(projectName))
      val reads = reads(detail.sourceIds.map(sourceLabel), base)
      val autonomy = autonomy(detail.autonomyRung, base)
      return AutomationSentence(
        when (tense) {
          Tense.Present -> listOf(
            Part(trigger(detail), AutomationSection.Schedule), Part(", "),
            Part(projects, AutomationSection.Scope), Part(", "),
            Part(reads, AutomationSection.Scope), Part(" and "),
            Part(autonomy, AutomationSection.Behaviour), Part("."),
          )
          Tense.FirstRun -> listOf(
            Part("Its first run will "), Part(reads, AutomationSection.Scope), Part(" "),
            Part(projects, AutomationSection.Scope), Part(" and "),
            Part(autonomy, AutomationSection.Behaviour), Part("."),
          )
        },
      )
    }

    /** "At 9:00 on weekdays", "When an issue is assigned to you", "When you run it". */
    fun trigger(detail: RemoteAutomationDetail): String = when (detail.triggerKind) {
      RemoteAutomationTriggerKind.schedule -> detail.cron?.let { cronPhrase(it, detail.timezone) } ?: "On a schedule"
      RemoteAutomationTriggerKind.once ->
        detail.runAt?.let { Labels.onceLabel(it, detail.timezone) }?.replaceFirst("Once, ", "Once, on ") ?: "Once"
      RemoteAutomationTriggerKind.webhook -> "When its webhook is called"
      RemoteAutomationTriggerKind.slack ->
        detail.slackChannel?.let { "When a message arrives in ${Labels.slackChannel(it.name)}" } ?: "When a Slack message arrives"
      RemoteAutomationTriggerKind.signal -> {
        val on = events(detail.signal?.on.orEmpty())
        val at = detail.signal?.takeIf { it.fire == RemoteSignalTriggerFire.daily }?.dailyAt
        if (at == null) "When $on" else "At ${if (at.length == 5 && at.startsWith("0")) at.drop(1) else at} every day, after $on"
      }
      else -> "When you run it"
    }

    /** "or wait for an issue assigned to you" under the first-run card; null for a manual trigger. */
    fun waitFor(detail: RemoteAutomationDetail): String? = when (detail.triggerKind) {
      RemoteAutomationTriggerKind.schedule, RemoteAutomationTriggerKind.once -> "or wait for its first scheduled run"
      RemoteAutomationTriggerKind.signal, RemoteAutomationTriggerKind.webhook, RemoteAutomationTriggerKind.slack ->
        // A daily signal run reads "At 9:00 every day, after …": it waits for that time.
        trigger(detail).let { if (it.startsWith("When ")) "or wait until " + lowercasedFirst(it.removePrefix("When ")) else "or wait for its first scheduled run" }
      else -> null
    }

    /** "Runs when an issue is assigned to you": the status line of an automation with no next time. */
    fun runsWhen(detail: RemoteAutomationDetail): String =
      if (isManual(detail)) "Runs only when you press Run Now" else "Runs " + lowercasedFirst(trigger(detail))

    private fun isManual(detail: RemoteAutomationDetail) = detail.triggerKind !in listOf(
      RemoteAutomationTriggerKind.schedule, RemoteAutomationTriggerKind.once, RemoteAutomationTriggerKind.webhook,
      RemoteAutomationTriggerKind.slack, RemoteAutomationTriggerKind.signal,
    )

    internal fun events(on: List<RemoteSignalEventKind>): String = when (on.size) {
      0 -> "an event arrives"
      1 -> event(on[0])
      2 -> "${event(on[0])} or ${event(on[1])}"
      else -> "any of ${on.size} events happens"
    }

    internal fun event(event: RemoteSignalEventKind): String = when (event) {
      RemoteSignalEventKind.newIssue -> "a new issue is opened"
      RemoteSignalEventKind.newPr -> "a pull request is opened"
      RemoteSignalEventKind.assigned -> "an issue is assigned to you"
      RemoteSignalEventKind.reviewRequested -> "your review is requested"
      RemoteSignalEventKind.ciFailed -> "your CI fails"
      RemoteSignalEventKind.mentioned -> "you're mentioned"
      RemoteSignalEventKind.threadReply -> "a followed thread gets a reply"
      RemoteSignalEventKind.channelMessage -> "a followed channel gets a message"
      RemoteSignalEventKind.featureMentioned -> "a followed feature is mentioned"
      RemoteSignalEventKind.prComment -> "a followed pull request gets a comment"
      RemoteSignalEventKind.projectIssue -> "an issue is opened in a followed project"
      RemoteSignalEventKind.issueComment -> "a followed issue gets a comment"
      else -> "a ${event.rawValue.replace('_', ' ')} event arrives"
    }

    /** `Labels.cronLabel` read as the start of a sentence: "09:00 weekdays" → "At 9:00 on weekdays". */
    fun cronPhrase(cron: String, timezone: String?): String {
      val label = Labels.cronLabel(cron, timezone)
      if (label == cron) return "On the schedule $cron"
      val pieces = label.split(" ", limit = 2)
      if (pieces.size != 2 || pieces[0].length != 5 || pieces[0][2] != ':') {
        return label.replaceFirstChar { it.uppercase() }
      }
      val time = pieces[0].removePrefix("0")
      val rest = pieces[1]
      return when {
        rest == "daily" -> "At $time every day"
        rest.startsWith("monthly on the ") -> "At $time on the ${rest.removePrefix("monthly on the ")} of each month"
        else -> "At $time on $rest"
      }
    }

    internal fun projects(names: List<String>): String = if (names.isEmpty()) "with no project" else "in " + list(names)

    internal fun reads(sources: List<String>, base: Boolean): String = when {
      sources.isEmpty() -> if (base) "follow its playbook" else "follows its playbook"
      else -> (if (base) "read " else "reads ") + list(sources)
    }

    internal fun autonomy(rung: Autonomy?, base: Boolean): String = when (rung) {
      Autonomy.Propose -> if (base) "propose what's worth doing" else "proposes what's worth doing"
      Autonomy.Draft -> if (base) "draft the changes on a branch" else "drafts the changes on a branch"
      Autonomy.Pr -> if (base) "open draft pull requests" else "opens draft pull requests"
      Autonomy.AutoMerge -> if (base) "merge its pull requests once CI is green" else "merges its pull requests once CI is green"
      null -> if (base) "act at your default autonomy" else "acts at your default autonomy"
    }

    /** "A", "A and B", "A, B and C", "A, B and 3 more". */
    internal fun list(names: List<String>): String = when (names.size) {
      1 -> names[0]
      2, 3 -> names.dropLast(1).joinToString(", ") + " and " + names.last()
      else -> names.take(2).joinToString(", ") + " and ${names.size - 2} more"
    }

    private fun lowercasedFirst(text: String) = text.replaceFirstChar { it.lowercase() }
  }
}
