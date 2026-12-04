package dev.houwert.argus.core.settings

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.DiskCategory
import dev.houwert.argus.kit.protocol.generated.DiskCategoryUsage
import dev.houwert.argus.kit.protocol.generated.DiskCleanupPolicy
import dev.houwert.argus.kit.protocol.generated.DiskItem
import dev.houwert.argus.kit.protocol.generated.DiskReclaim
import dev.houwert.argus.kit.protocol.generated.DiskUsage
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What Argus left on the computer's disk and the policy that reclaims it, for Settings → Worktrees. Call from the store's dispatcher. */
class DiskUsageModel(private val backend: () -> HostBackend?) {
  constructor(host: HostStore) : this({ host.backend })

  private val _usage = MutableStateFlow<DiskUsage?>(null)
  val usage: StateFlow<DiskUsage?> = _usage.asStateFlow()
  private val _reclaiming = MutableStateFlow(false)
  val reclaiming: StateFlow<Boolean> = _reclaiming.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()

  suspend fun load() {
    val backend = backend() ?: return
    try {
      _usage.value = backend.request(Methods.DiskUsage, MethodsTypes.DiskUsageParams())
      _error.value = null
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    }
  }

  suspend fun setPolicy(next: DiskCleanupPolicy): Boolean {
    val backend = backend() ?: return false
    val previous = _usage.value
    _usage.value = previous?.copy(policy = next)
    return try {
      val saved = backend.request(Methods.DiskSetPolicy, next)
      _usage.value = _usage.value?.copy(policy = saved)
      true
    } catch (e: Exception) {
      _usage.value = previous
      _error.value = HostStore.describe(e)
      false
    }
  }

  /** `null` reclaims every category, released folders included. */
  suspend fun reclaim(categories: List<DiskCategory>? = null): DiskReclaim? {
    val backend = backend() ?: return null
    if (_reclaiming.value) return null
    _reclaiming.value = true
    return try {
      backend.request(Methods.DiskReclaim, MethodsTypes.DiskReclaimParams(categories)).also { load() }
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
      null
    } finally {
      _reclaiming.value = false
    }
  }

  /** Gallery and previews render the usage without a host. */
  fun fill(usage: DiskUsage) { _usage.value = usage }

  companion object {
    /** Categories with something in them, in the protocol's order. */
    fun nonEmpty(usage: DiskUsage?): List<DiskCategoryUsage> =
      usage?.categories.orEmpty().filter { it.count > 0 }.sortedBy { DiskCategory.entries.indexOf(it.category) }

    /** The largest items first; items the scan couldn't size go last. */
    fun largest(category: DiskCategoryUsage, limit: Int = 5): List<DiskItem> =
      category.items.sortedByDescending { it.bytes ?: -1.0 }.take(limit)
  }
}
