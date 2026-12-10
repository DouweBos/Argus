package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

// Moving a chat to another runner in place: same agent, tab and transcript. The host captures the telemetry.

/**
 * Moves the agent to [runnerId] on [model] (null: that runner's default). True when the host waits
 * for the running reply to finish first. Throws the host's reason.
 */
suspend fun HostStore.switchRunner(agentId: String, runnerId: String, model: String?): Boolean {
  val backend = backend ?: throw TransportException.NotReady()
  val result = backend.request(Methods.AgentsSwitchRunner, MethodsTypes.AgentsSwitchRunnerParams(agentId, runnerId, model))
  if (!result.deferred) loadAgentStatus(agentId)
  return result.deferred
}
