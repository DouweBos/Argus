package dev.houwert.argus.core.ci

import dev.houwert.argus.core.ci.CiCards.isActive
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.CiCardSource
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * The chat's live Actions run and pull request checks cards, by run and by pull request, shared by
 * every card showing one (a message's link and a tool call's watch make one read). The host caches
 * the reads behind them; the cards decide when to read through [CiCards.needsRead].
 */
class CiCardStore(private val host: HostStore, private val clock: () -> Instant = Instant::now) {
  private val _runs = MutableStateFlow(emptyMap<Long, CiCardEntry<CiRunCard>>())
  val runs: StateFlow<Map<Long, CiCardEntry<CiRunCard>>> = _runs.asStateFlow()
  private val _checks = MutableStateFlow(emptyMap<String, CiCardEntry<CiChecksCard>>())
  val checks: StateFlow<Map<String, CiCardEntry<CiChecksCard>>> = _checks.asStateFlow()

  /** Runs and checks a scoped grant can't read: no card, and no more asking. */
  private val _denied = MutableStateFlow(emptySet<String>())
  val denied: StateFlow<Set<String>> = _denied.asStateFlow()

  fun runNeedsRead(runId: Long): Boolean = CiCards.needsRead(_runs.value[runId], runKey(runId) in _denied.value) { it.isActive }

  fun checksNeedRead(key: String): Boolean = CiCards.needsRead(_checks.value[key], key in _denied.value) { it.isActive }

  suspend fun readRun(repo: String?, runId: Long, sessionId: String?, source: CiCardSource) {
    val backend = host.backend ?: return
    if (justRead(_runs.value[runId]) || runKey(runId) in _denied.value) return
    val card = try {
      backend.request(Methods.ActionsRunCard, MethodsTypes.ActionsRunCardParams(repo, runId, sessionId, source)).card
    } catch (e: Exception) {
      if (HostStore.isCancellation(e)) throw e
      if (CiCards.isDenied(e)) _denied.update { it + runKey(runId) }
      null
    }
    _runs.update { map -> CiCards.merge(map[runId], card, { it.unavailable }, clock())?.let { map + (runId to it) } ?: map }
  }

  /**
   * A pull request's checks under [key] (see [checksKey]); without [number] the session branch's
   * pull request, whose repository and number the card then carries.
   */
  suspend fun readChecks(key: String, repo: String?, number: Int?, sessionId: String?, source: CiCardSource) {
    val backend = host.backend ?: return
    if (justRead(_checks.value[key]) || key in _denied.value) return
    val card = try {
      backend.request(Methods.ActionsChecksCard, MethodsTypes.ActionsChecksCardParams(repo, number?.toLong(), sessionId, source)).card
    } catch (e: Exception) {
      if (HostStore.isCancellation(e)) throw e
      if (CiCards.isDenied(e)) _denied.update { it + key }
      null
    }
    _checks.update { map -> CiCards.merge(map[key], card, { it.unavailable }, clock())?.let { map + (key to it) } ?: map }
  }

  // Two cards for one run (a link and a watch) poll on their own clocks; one read serves both.
  private fun justRead(entry: CiCardEntry<*>?) = entry != null && !entry.stale && Duration.between(entry.readAt, clock()).seconds < 5

  fun clear() {
    _runs.value = emptyMap()
    _checks.value = emptyMap()
    _denied.value = emptySet()
  }

  companion object {
    fun runKey(runId: Long) = "run:$runId"

    /** `acme/web#482`, or the session's branch when the command named no pull request. */
    fun checksKey(repo: String?, number: Int?, sessionId: String?): String =
      if (repo != null && number != null) "${repo.lowercase()}#$number" else "session:$sessionId:${repo.orEmpty()}#${number ?: ""}"
  }
}
