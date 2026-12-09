package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.AutonomyLevel
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateProjectAutonomy
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ProjectAutonomyTest {
  private val argus = "/w/argus"
  private val site = "/w/site"

  @Test
  fun readsTheTeammatesOverridesAndSkipsUnknownRungs() {
    val teammate = Teammate(
      "r", "PR Reviewer", "pr", "", TeammateColor.blue, teammateAvatar(null), enabled = true,
      scope = TeammateScope(listOf(argus, site)), sourceIds = emptyList(), autonomy = AutonomyLevel("propose"),
      projectAutonomy = listOf(
        TeammateProjectAutonomy(argus, AutonomyLevel("auto_merge")),
        TeammateProjectAutonomy(site, AutonomyLevel("someday")),
      ),
      guardrails = AutomationGuardrails(0.7, 1.0, 20.0, 5.0, 30.0, emptyList(), false, false, false), createdAt = 0.0, updatedAt = 0.0,
    )
    assertEquals(mapOf(argus to Autonomy.AutoMerge), ProjectAutonomy.of(teammate))
  }

  @Test
  fun sendsOnlyProjectsInScopeInScopeOrder() {
    val wire = ProjectAutonomy.wire(mapOf(site to Autonomy.Draft, argus to Autonomy.AutoMerge, "/w/gone" to Autonomy.Pr), listOf(argus, site))
    assertEquals(listOf(argus to "auto_merge", site to "draft"), wire.map { it.repoRoot to it.autonomy.rawValue })
  }

  @Test
  fun patchIsNullWhenNothingInScopeChanged() {
    val saved = mapOf(argus to Autonomy.AutoMerge)
    assertNull(ProjectAutonomy.patch(saved, listOf(argus), saved, listOf(argus)))
    // An override outside the scope on both sides isn't a change.
    assertNull(ProjectAutonomy.patch(saved + ("/w/gone" to Autonomy.Pr), listOf(argus), saved, listOf(argus)))
  }

  @Test
  fun clearingTheLastOverrideSendsAnEmptyList() {
    assertEquals(emptyList(), ProjectAutonomy.patch(mapOf(argus to Autonomy.AutoMerge), listOf(argus), emptyMap(), listOf(argus)))
  }

  @Test
  fun droppingAProjectFromScopeDropsItsOverride() {
    val overrides = mapOf(argus to Autonomy.AutoMerge, site to Autonomy.Propose)
    val patch = ProjectAutonomy.patch(overrides, listOf(argus, site), overrides, listOf(argus))
    assertEquals(listOf(argus), patch?.map { it.repoRoot })
  }

  @Test
  fun defaultNamesTheTeammatesLevel() {
    assertEquals("Default (Propose)", ProjectAutonomy.defaultLabel(Autonomy.Propose))
    assertEquals("Default (Inherit)", ProjectAutonomy.defaultLabel(null))
  }
}
