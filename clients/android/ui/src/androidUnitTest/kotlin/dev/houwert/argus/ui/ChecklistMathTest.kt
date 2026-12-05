package dev.houwert.argus.ui

import dev.houwert.argus.ui.components.ChecklistMath
import dev.houwert.argus.ui.components.ToggleOption
import org.junit.Test
import org.junit.Assert.assertEquals

class ChecklistMathTest {
  private val options = listOf(ToggleOption("/w/argus", "argus"), ToggleOption("/w/website", "website"), ToggleOption("/w/docs", "docs"))

  @Test
  fun searchMatchesNameOrPathIgnoringCase() {
    assertEquals(listOf("argus"), ChecklistMath.filter(options, " ARG ").map { it.label })
    assertEquals(options, ChecklistMath.filter(options, ""))
  }

  @Test
  fun selectAllPicksTheShownRestAndClearDropsOnlyThem() {
    val shown = listOf("/w/argus", "/w/docs")
    assertEquals(listOf("/w/website", "/w/argus", "/w/docs"), ChecklistMath.toggleAll(listOf("/w/website"), shown))
    assertEquals(listOf("/w/website"), ChecklistMath.toggleAll(listOf("/w/website", "/w/argus", "/w/docs"), shown))
  }
}
