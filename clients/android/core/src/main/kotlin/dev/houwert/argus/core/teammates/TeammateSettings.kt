package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationGuardrails

/** A teammate's settings overview: one row per page, each with the value it currently holds. */
object TeammateSettings {
  fun title(page: TeammatePage): String = when (page) {
    is TeammatePage.Chat -> "Conversation"
    TeammatePage.Overview -> "Settings"
    TeammatePage.Profile -> "Profile"
    TeammatePage.Soul -> "Soul"
    TeammatePage.Projects -> "Projects"
    TeammatePage.Autonomy -> "Autonomy"
    TeammatePage.Duties -> "Duties"
    TeammatePage.Memory -> "Memory"
  }

  fun summary(page: TeammatePage, detail: MethodsTypes.TeammatesGetResult, projectNames: Map<String, String> = emptyMap()): String? {
    val teammate = detail.teammate
    return when (page) {
      is TeammatePage.Chat, TeammatePage.Overview -> null
      TeammatePage.Profile -> TeammateText.handle(teammate.handle)
      TeammatePage.Soul -> if (detail.soul.isBlank()) "Empty" else null
      TeammatePage.Projects -> AutomationSections.names(teammate.scope.repoRoots.map { projectNames[it] ?: it.substringAfterLast('/') })
      TeammatePage.Autonomy -> autonomy(Autonomy.fromRaw(teammate.autonomy?.rawValue), ProjectAutonomy.wire(ProjectAutonomy.of(teammate), teammate.scope.repoRoots).size)
      TeammatePage.Duties -> count(detail.duties.size)
      TeammatePage.Memory -> count(detail.memoryCount.toInt())
    }
  }

  /** "Propose", or "Propose, 2 per project" when some projects replace it. */
  fun autonomy(rung: Autonomy?, overrides: Int): String {
    val base = rung?.label ?: "Inherit"
    return if (overrides == 0) base else "$base, $overrides per project"
  }

  private fun count(n: Int): String = if (n == 0) "None" else "$n"

  /** A teammate's guardrails in the shape the automation guardrail fields edit, and back. */
  fun editable(g: AutomationGuardrails) = RemoteAutomationGuardrails(
    g.confidenceThreshold, g.maxConcurrentSessions, g.maxFilesChanged, g.maxCostUsdPerRun, g.maxRunMinutes, g.pathDenylist,
    g.requireCleanCi, g.retryOtherAccounts, g.pushToExistingBranches,
  )

  fun wire(g: RemoteAutomationGuardrails) = AutomationGuardrails(
    g.confidenceThreshold, g.maxConcurrentSessions, g.maxFilesChanged, g.maxCostUsdPerRun, g.maxRunMinutes, g.pathDenylist,
    g.requireCleanCi, g.retryOtherAccounts ?: true, g.pushToExistingBranches ?: false,
  )
}
