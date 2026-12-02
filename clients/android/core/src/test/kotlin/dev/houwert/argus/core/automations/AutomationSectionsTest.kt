package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteSignalSource
import dev.houwert.argus.kit.protocol.generated.RemoteSignalSourceMode
import dev.houwert.argus.kit.protocol.generated.SlackChannelRef
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AutomationSectionsTest {
  private val detail = newAutomationDetail(name = "Stale pull requests", playbook = "# Stale\n\nList them.", precheckCommand = null, continueConversation = null)

  @Test
  fun hidesReportingAndRunStartWhenTheComputerHasNeither() {
    val visible = AutomationSections.visible(detail)
    assertFalse(AutomationSection.Reporting in visible)
    assertFalse(AutomationSection.Start in visible)
    val full = AutomationSections.visible(detail.copy(reportSlackChannel = SlackChannelRef("C1", "deploys"), precheckCommand = ""))
    assertEquals(AutomationSection.entries.toList(), full)
  }

  @Test
  fun summarisesEachSection() {
    val d = detail.copy(
      repoRoots = listOf("/w/argus", "/w/peacock", "/w/site"), sourceIds = listOf("github"),
      autonomy = null, precheckCommand = "./check.sh", continueConversation = true,
    ).withAutonomy(Autonomy.Pr)
    val sources = listOf(RemoteSignalSource("github", "GitHub pull requests", RemoteSignalSourceMode.native, true))
    fun s(section: AutomationSection) = AutomationSections.summary(section, d, mapOf("/w/argus" to "Argus"), sources, memoryCount = 0)
    assertEquals("Argus, peacock +1", s(AutomationSection.Projects))
    assertEquals("GitHub pull requests", s(AutomationSection.Sources))
    assertEquals("Pull request", s(AutomationSection.Autonomy))
    assertEquals("Default", s(AutomationSection.Model))
    assertEquals("Precheck, continues", s(AutomationSection.Start))
    assertEquals("3 lines", s(AutomationSection.Playbook))
    assertEquals("None", s(AutomationSection.Memory))
    assertEquals(null, s(AutomationSection.General))
  }

  @Test
  fun namesFallBackToNone() {
    assertEquals("None", AutomationSections.names(emptyList()))
    assertTrue(AutomationSections.names(listOf("a", "b")) == "a, b")
  }
}
