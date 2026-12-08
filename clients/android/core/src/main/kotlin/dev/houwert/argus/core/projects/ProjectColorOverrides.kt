package dev.houwert.argus.core.projects

import dev.houwert.argus.kit.protocol.generated.ProjectColor
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Badge colours the user picked, by repo root, from every attached computer. One registry so
 * every badge, tab and chip honours them without each call site threading a store through.
 */
object ProjectColorOverrides {
  private val byOwner = MutableStateFlow(emptyMap<Any, Map<String, ProjectColor>>())
  private val _colors = MutableStateFlow(emptyMap<String, ProjectColor>())
  val colors: StateFlow<Map<String, ProjectColor>> = _colors.asStateFlow()

  /** Replaces what [owner] (a host store) knows; an empty list forgets it. */
  fun publish(owner: Any, projects: List<RemoteProject>) {
    val picked = projects.mapNotNull { p -> p.color?.let { p.repoRoot to it } }.toMap()
    byOwner.update { all -> if (picked.isEmpty()) all - owner else all + (owner to picked) }
    _colors.value = byOwner.value.values.fold(emptyMap()) { acc, m -> acc + m }
  }
}
