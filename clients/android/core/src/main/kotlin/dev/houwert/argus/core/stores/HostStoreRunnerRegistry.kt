package dev.houwert.argus.core.stores

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.settings.RunnerRegistrySections
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent

/** The ACP Registry's agents; [refresh] fetches the registry again instead of the computer's saved copy. */
suspend fun HostStore.loadRunnerRegistry(refresh: Boolean = false) {
  val backend = backend ?: return
  try {
    _runnerRegistry.value = backend.request(Methods.RunnersRegistry, MethodsTypes.RunnersRegistryParams(refresh.takeIf { it }))
    _runnerRegistryError.value = null
  } catch (e: Exception) {
    _runnerRegistryError.value = HostStore.describe(e)
    report(e, "runner_registry")
  }
}

/** Adds the agent as a runner; a binary returns still installing and finishes on the computer. */
suspend fun HostStore.addRegistryRunner(id: String) = actOnRegistryAgent(id) {
  it.request(Methods.RunnersRegistryAdd, MethodsTypes.RunnersRegistryAddParams(id)).agent
}

suspend fun HostStore.updateRegistryRunner(id: String) = actOnRegistryAgent(id) {
  it.request(Methods.RunnersRegistryUpdate, MethodsTypes.RunnersRegistryUpdateParams(id)).agent
}

suspend fun HostStore.removeRegistryRunner(id: String) = actOnRegistryAgent(id) {
  it.request(Methods.RunnersRegistryRemove, MethodsTypes.RunnersRegistryRemoveParams(id)).agent
}

private suspend fun HostStore.actOnRegistryAgent(
  id: String,
  call: suspend (HostBackend) -> RunnerRegistryAgent?,
) {
  val backend = backend ?: return report(HostStore.offlineError, "runner_registry")
  try {
    val agent = call(backend)
    _runnerRegistry.value = _runnerRegistry.value?.let { RunnerRegistrySections.replacing(it, id, agent) }
  } catch (e: Exception) {
    report(e, "runner_registry")
  }
}
