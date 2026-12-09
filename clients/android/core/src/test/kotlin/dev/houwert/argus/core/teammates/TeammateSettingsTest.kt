package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.AutonomyLevel
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateProjectAutonomy
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import kotlin.test.Test
import kotlin.test.assertEquals

class TeammateSettingsTest {
  private val guardrails = AutomationGuardrails(0.7, 1.0, 20.0, 5.0, 30.0, listOf("infra/**"), false, false, false)
  private val teammate = Teammate(
    "r", "PR Reviewer", "pr", "", TeammateColor.blue, teammateAvatar(null), enabled = true,
    scope = TeammateScope(listOf("/w/argus", "/w/site")), sourceIds = emptyList(), autonomy = AutonomyLevel("propose"),
    projectAutonomy = listOf(TeammateProjectAutonomy("/w/argus", AutonomyLevel("auto_merge")), TeammateProjectAutonomy("/w/gone", AutonomyLevel("pr"))),
    guardrails = guardrails, createdAt = 0.0, updatedAt = 0.0,
  )
  private val detail = MethodsTypes.TeammatesGetResult(teammate, soul = "", duties = emptyList(), memoryCount = 3.0)

  @Test
  fun summarisesEachPage() {
    fun s(page: TeammatePage) = TeammateSettings.summary(page, detail, mapOf("/w/argus" to "Argus"))
    assertEquals("@pr", s(TeammatePage.Profile))
    assertEquals("Empty", s(TeammatePage.Soul))
    assertEquals("Argus, site", s(TeammatePage.Projects))
    // Only overrides for projects in scope count.
    assertEquals("Propose, 1 per project", s(TeammatePage.Autonomy))
    assertEquals("None", s(TeammatePage.Duties))
    assertEquals("3", s(TeammatePage.Memory))
    assertEquals("Inherit", TeammateSettings.autonomy(null, 0))
    assertEquals(Autonomy.Propose.label, TeammateSettings.autonomy(Autonomy.Propose, 0))
  }

  @Test
  fun guardrailsRoundTrip() {
    assertEquals(guardrails, TeammateSettings.wire(TeammateSettings.editable(guardrails)))
  }
}
