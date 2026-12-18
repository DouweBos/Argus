package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateScope

internal fun teammate(handle: String, name: String, enabled: Boolean = true) = Teammate(
  "t-$handle", name, handle, "", TeammateColor.blue, teammateAvatar(null), enabled = enabled,
  scope = TeammateScope(emptyList()), sourceIds = emptyList(),
  guardrails = AutomationGuardrails(0.7, 1.0, 20.0, 5.0, 30.0, emptyList(), false, false, false),
  createdAt = 0.0, updatedAt = 0.0,
)

internal val testTeammates = listOf(
  teammate("reviewer", "PR Reviewer"),
  teammate("release-notes", "Release Notes Writer", enabled = false),
  teammate("standup", "Standup Prep"),
  teammate("ci-fixer", "CI Fixer"),
  teammate("triage", "Issue Triage"),
)
