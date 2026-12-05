package dev.houwert.argus.desktop.palette

import dev.houwert.argus.ui.icons.Icon
import kotlin.test.Test
import kotlin.test.assertEquals

class PaletteSearchTest {
  private fun item(title: String, kind: PaletteItem.Kind = PaletteItem.Kind.Command, subtitle: String? = null) =
    PaletteItem(title, title, Icon.gear, kind, subtitle = subtitle) {}

  private val items = listOf(
    item("New Session"), item("Toggle Side Panel"), item("Settings: Agents"), item("Agents", PaletteItem.Kind.Screen),
    item("fix-login", PaletteItem.Kind.Session, subtitle = "web"), item("web", PaletteItem.Kind.Project),
  )

  @Test
  fun anEmptyQueryLeavesSessionsOut() {
    assertEquals(5, PaletteSearch.filter(items, " ").size)
  }

  @Test
  fun prefixesBeatWordsBeatSubstringsBeatSubtitles() {
    assertEquals(listOf("Agents", "Settings: Agents"), PaletteSearch.filter(items, "agen").map { it.title })
    assertEquals(listOf("web", "fix-login"), PaletteSearch.filter(items, "web").map { it.title })
    assertEquals(listOf("Toggle Side Panel"), PaletteSearch.filter(items, "tsp").map { it.title })
    assertEquals(listOf("fix-login"), PaletteSearch.filter(items, "login").map { it.title })
  }
}
