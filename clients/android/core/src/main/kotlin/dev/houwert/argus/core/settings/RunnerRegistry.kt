package dev.houwert.argus.core.settings

import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryDistribution
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryListing
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryStatus

/** The one control an ACP Registry row ends with. */
enum class RunnerRegistryAction(val title: String) {
  Installing("Installing"),
  Update("Update"),
  Remove("Remove"),
  Retry("Retry"),
  Add("Add"),
  Unavailable("Unavailable"),
}

val RunnerRegistryAgent.isInstalling: Boolean get() = status == RunnerRegistryStatus.installing

val RunnerRegistryAgent.registryAction: RunnerRegistryAction
  get() = when {
    isInstalling -> RunnerRegistryAction.Installing
    status == RunnerRegistryStatus.failed -> RunnerRegistryAction.Retry
    installed != null && updateAvailable -> RunnerRegistryAction.Update
    installed != null -> RunnerRegistryAction.Remove
    distribution != null -> RunnerRegistryAction.Add
    else -> RunnerRegistryAction.Unavailable
  }

/** A failed add retries the add; a failed update, the update. */
val RunnerRegistryAgent.retriesUpdate: Boolean get() = installed != null

/** Offered from the row's menu when its trailing control is something else, like Update. */
val RunnerRegistryAgent.canRemove: Boolean get() = installed != null && !isInstalling

/** The installed version, or `1.0 → 1.1` when the registry has a newer one. */
val RunnerRegistryAgent.versionLabel: String
  get() {
    val current = installed?.version ?: return version
    return if (updateAvailable && current != version) "$current → $version" else current
  }

val RunnerRegistryDistribution.label: String
  get() = when (this) {
    RunnerRegistryDistribution.npx -> "npx"
    RunnerRegistryDistribution.uvx -> "uvx"
    RunnerRegistryDistribution.binary -> "Binary"
    else -> rawValue
  }

/** License, then how it runs: what it runs as once added, else what adding it would use. */
val RunnerRegistryAgent.metaLine: String
  get() = listOfNotNull(license, (installed?.distribution ?: distribution)?.label).joinToString(" · ")

/** The registry minus Argus's built-in runners, searched, split into what's added and what isn't. */
class RunnerRegistrySections(agents: List<RunnerRegistryAgent>, query: String = "") {
  private val listed: List<RunnerRegistryAgent> = agents.filter { it.builtInRunnerId == null }
  val builtInCount: Int = agents.size - listed.size
  private val matching: List<RunnerRegistryAgent> = query.trim().let { q ->
    if (q.isEmpty()) listed else listed.filter { a -> listOf(a.name, a.description, a.id).any { it.contains(q, ignoreCase = true) } }
  }
  private val byName: List<RunnerRegistryAgent> = matching.sortedBy { it.name.lowercase() }
  val added: List<RunnerRegistryAgent> = byName.filter { a -> a.installed != null || a.isInstalling }
  val available: List<RunnerRegistryAgent> = byName.filterNot { a -> a.installed != null || a.isInstalling }
  val isEmpty: Boolean get() = added.isEmpty() && available.isEmpty()
  /** Re-list while the computer finishes an install. */
  val anyInstalling: Boolean = listed.any { a -> a.isInstalling }

  companion object {
    /** The listing with [id]'s agent swapped for what an action returned; null drops it. */
    fun replacing(listing: RunnerRegistryListing, id: String, agent: RunnerRegistryAgent?): RunnerRegistryListing =
      listing.copy(agents = listing.agents.mapNotNull { if (it.id == id) agent else it })
  }
}
