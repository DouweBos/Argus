package dev.houwert.argus.desktop.shell

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.ui.icons.Icon
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class DesktopSlotsTest {
  @Test
  fun tabsAreOfferedInOrderWhereTheyApply() {
    val slots = DesktopSlots()
    slots.register(RuntimeTab("b", "B", Icon.web, order = 2) {})
    slots.register(RuntimeTab("a", "A", Icon.web, order = 1, available = { true }) {})
    assertEquals(listOf("a", "b"), slots.runtimeTabs(ArgusRoute.Session("s")).map { it.id })
    assertEquals(listOf("a"), slots.runtimeTabs(ArgusRoute.Home).map { it.id })
  }

  @Test
  fun aSecondRegistrationOfAnIdFails() {
    val slots = DesktopSlots()
    slots.register(RuntimeTab("a", "A", Icon.web, order = 1) {})
    assertFailsWith<IllegalArgumentException> { slots.register(RuntimeTab("a", "A", Icon.web, order = 1) {}) }
  }

  @Test
  fun theStandardSlotsClaimGitCodeDevicesAndAutomations() {
    val slots = DesktopSlots.standard()
    assertEquals("git", slots.center(ArgusRoute.SessionGit("s", GitRoute.Working))?.id)
    assertEquals("code", slots.center(ArgusRoute.SessionCode("s"))?.id)
    assertEquals("runtime.screens", slots.center(ArgusRoute.Devices)?.id)
    assertNull(slots.center(ArgusRoute.Session("s")))
    // An automation's Overview and pages get the page list; a run stays the shared screen's.
    assertEquals("automation", slots.center(ArgusRoute.Automation("a"))?.id)
    assertEquals("automation", slots.center(ArgusRoute.AutomationSettings("a", AutomationSection.Scope))?.id)
    assertNull(slots.center(ArgusRoute.Automation("a", "r1")))
    assertEquals(PanelTabRef("terminal", "pty1").key, "terminal:pty1")
  }
}
