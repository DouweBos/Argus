package dev.houwert.argus.desktop.palette

import androidx.compose.ui.graphics.vector.ImageVector

/** One palette row: a command or a jump to something, with what it runs. */
data class PaletteItem(
  val id: String,
  val title: String,
  val icon: ImageVector,
  val kind: Kind,
  val subtitle: String? = null,
  val hint: String? = null,
  val run: () -> Unit,
) {
  /** What it is, for telemetry and the section it sits in. */
  enum class Kind(val label: String) { Command("Commands"), Screen("Go to"), Session("Sessions"), Project("Projects") }
}

/** Which items match a query, best first: a title that starts with it, then one that has it, then a subtitle. */
object PaletteSearch {
  fun filter(items: List<PaletteItem>, query: String, limit: Int = 50): List<PaletteItem> {
    val q = query.trim()
    if (q.isEmpty()) return items.filter { it.kind != PaletteItem.Kind.Session }.take(limit)
    return items.mapNotNull { item -> score(item, q)?.let { item to it } }
      .sortedBy { it.second }
      .map { it.first }
      .take(limit)
  }

  private fun score(item: PaletteItem, q: String): Int? {
    val title = item.title
    return when {
      title.startsWith(q, ignoreCase = true) -> 0
      title.split(' ', '-', '/', '_').any { it.startsWith(q, ignoreCase = true) } -> 1
      title.contains(q, ignoreCase = true) -> 2
      item.subtitle?.contains(q, ignoreCase = true) == true -> 3
      initials(title).startsWith(q, ignoreCase = true) -> 4
      else -> null
    }
  }

  private fun initials(text: String) = text.split(' ').filter { it.isNotEmpty() }.joinToString("") { it.take(1) }
}
