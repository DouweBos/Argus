package dev.houwert.argus.core.stores

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import kotlinx.coroutines.flow.update

// A signal trigger's Following list. The computer owns it and counts each change; every call
// answers with the whole automation, which replaces the cached detail.

/** Follows a pasted link; null when the computer couldn't. */
suspend fun AutomationsStore.followAdd(automationId: String, url: String, reason: String? = null): RemoteAutomationDetail? =
  follow("Couldn't follow that link") {
    request(Methods.AutomationsFollowAdd, MethodsTypes.AutomationsFollowAddParams(automationId, url.trim(), reason)).automation
  }

/** A new end for a follow and the items under it; null [endsAt] means no end. */
suspend fun AutomationsStore.followExtend(automationId: String, followId: String, endsAt: Double?): RemoteAutomationDetail? =
  follow("Couldn't extend that follow") {
    request(Methods.AutomationsFollowExtend, MethodsTypes.AutomationsFollowExtendParams(automationId, followId, endsAt)).automation
  }

suspend fun AutomationsStore.followRemove(automationId: String, followId: String): RemoteAutomationDetail? =
  follow("Couldn't stop following that") {
    request(Methods.AutomationsFollowRemove, MethodsTypes.AutomationsFollowRemoveParams(automationId, followId)).automation
  }

/**
 * One run looking back over [followIds] and the items derived from them; null when the computer
 * couldn't start it. A skipped run comes back with its reason in [RemoteAutomationRun.error].
 */
suspend fun AutomationsStore.followCatchUp(automationId: String, followIds: List<String>): RemoteAutomationRun? {
  val backend = host.backend ?: return null
  return try {
    val run = backend.request(Methods.AutomationsFollowCatchUp, MethodsTypes.AutomationsFollowCatchUpParams(automationId, followIds)).run
    _runs.update { list -> listOf(run) + list.filterNot { it.id == run.id } }
    _error.value = null
    run
  } catch (e: Exception) {
    fail("Couldn't catch up", e)
    null
  }
}

private suspend fun AutomationsStore.follow(
  summary: String,
  call: suspend HostBackend.() -> RemoteAutomationDetail,
): RemoteAutomationDetail? {
  val backend = host.backend ?: return null
  return try {
    val detail = backend.call()
    _detailById.update { it + (detail.id to detail) }
    _error.value = null
    detail
  } catch (e: Exception) {
    fail(summary, e)
    null
  }
}
