package dev.houwert.argus.core.runnerupdates

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RunnerUpdatesState

// The "agent updates" card. The host checks, installs and remembers dismissals, so every client shows the same rows.

suspend fun HostStore.loadRunnerUpdates(refresh: Boolean = false) {
  val backend = backend ?: return
  runCatching { backend.request(Methods.RunnerUpdatesGet, MethodsTypes.RunnerUpdatesGetParams(refresh.takeIf { it })) }
    .getOrNull()?.let { _runnerUpdates.value = it }
}

suspend fun HostStore.updateRunner(runnerId: String) =
  runnerUpdatesRequest { it.request(Methods.RunnerUpdatesUpdate, MethodsTypes.RunnerUpdatesUpdateParams(runnerId)) }

/** No id dismisses every row. */
suspend fun HostStore.dismissRunnerUpdate(runnerId: String? = null) =
  runnerUpdatesRequest { it.request(Methods.RunnerUpdatesDismiss, MethodsTypes.RunnerUpdatesDismissParams(runnerId)) }

private suspend fun HostStore.runnerUpdatesRequest(
  call: suspend (HostBackend) -> RunnerUpdatesState,
): RunnerUpdatesState? {
  val backend = backend ?: return null
  return try {
    call(backend).also { _runnerUpdates.value = it }
  } catch (e: Exception) {
    report(e, "runner_updates")
    null
  }
}
