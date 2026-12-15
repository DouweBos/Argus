package dev.houwert.argus.core.automations

import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.SlackChannelRef
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AutomationSectionsTest {
  private val detail = newAutomationDetail(name = "Stale pull requests", playbook = "# Stale\n\nList them.", precheckCommand = null, continueConversation = null)

  @Test
  fun hidesReportingAndBeforeEachRunWhenTheComputerHasNeither() {
    assertFalse(AutomationSections.showsReporting(detail))
    assertFalse(AutomationSections.showsBeforeEachRun(detail))
    val full = detail.copy(reportSlackChannel = SlackChannelRef("C1", "deploys"), precheckCommand = "")
    assertTrue(AutomationSections.showsReporting(full))
    assertTrue(AutomationSections.showsBeforeEachRun(full))
  }

  @Test
  fun summarisesEachPage() {
    val d = detail.copy(repoRoots = listOf("/w/argus", "/w/peacock", "/w/site")).withAutonomy(Autonomy.Propose)
    fun s(section: AutomationSection) = AutomationSections.summary(section, d, mapOf("/w/argus" to "Argus"), memoryCount = 3)
    assertEquals("Stale", s(AutomationSection.Instructions))
    assertEquals("09:00 weekdays", s(AutomationSection.Schedule))
    assertEquals("Argus, peacock +1", s(AutomationSection.Scope))
    assertEquals("Propose", s(AutomationSection.Behaviour))
    assertEquals("3 memories", s(AutomationSection.Memory))
    assertEquals("Empty", AutomationSections.summary(AutomationSection.Instructions, d.copy(playbook = " \n")))
    assertEquals("Inherit", AutomationSections.summary(AutomationSection.Behaviour, d.withAutonomy(null)))
  }

  @Test
  fun marksTheChangedAndInvalidPages() {
    val draft = detail.copy(name = "", sourceIds = listOf("github"))
    val changed = AutomationSection.entries.filter { AutomationSections.changed(it, detail, draft) }
    assertEquals(listOf(AutomationSection.Instructions, AutomationSection.Scope), changed)
    assertTrue(AutomationSections.invalid(AutomationSection.Instructions, draft))
    assertFalse(AutomationSections.invalid(AutomationSection.Scope, draft))
    assertTrue(AutomationSections.invalid(AutomationSection.Schedule, draft.copy(cron = "nope")))
  }

  @Test
  fun pickingAnotherTriggerAndBackLeavesScheduleUnchanged() {
    val tried = detail.copy(triggerKind = RemoteAutomationTriggerKind.once, runAt = "2026-12-15T19:00")
    assertTrue(AutomationSections.changed(AutomationSection.Schedule, detail, tried))
    assertFalse(AutomationSections.changed(AutomationSection.Schedule, detail, tried.copy(triggerKind = detail.triggerKind)))
  }

  @Test
  fun namesFallBackToNone() {
    assertEquals("None", AutomationSections.names(emptyList()))
    assertTrue(AutomationSections.names(listOf("a", "b")) == "a, b")
  }
}
