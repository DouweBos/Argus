package dev.houwert.argus.core.backend

import dev.houwert.argus.kit.net.LocalTransport
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.EventEnvelope
import dev.houwert.argus.kit.protocol.IgnoredResult
import dev.houwert.argus.kit.protocol.RemoteCommand
import kotlin.time.Duration
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.JsonElement

/**
 * The desktop app's backend: the host it supervises, over [LocalTransport]. The socket's
 * connection is the console — every tier — so the shared stores work unchanged.
 *
 * [onPlatformRequest] gets the host's `platform.request` events (banners, opening URLs,
 * raising the window), which are the app's to answer, not a store's.
 */
class LocalBackend(
  val transport: LocalTransport,
  private val onPlatformRequest: (EventEnvelope) -> Unit = {},
) : HostBackend {
  constructor(socketPath: String, onPlatformRequest: (EventEnvelope) -> Unit = {}) :
    this(LocalTransport(socketPath), onPlatformRequest)

  override val kind = HostBackendKind.Local

  override fun events(): Flow<HostEvent> = flow {
    transport.start()
    emit(HostEvent.State(transport.state.value))
    transport.events.collect {
      when (it) {
        is Transport.Event.StateChanged -> emit(HostEvent.State(it.state))
        is Transport.Event.Message ->
          if (it.envelope.event == PLATFORM_REQUEST) onPlatformRequest(it.envelope) else emit(HostEvent.Event(it.envelope))
        is Transport.Event.Media -> emit(HostEvent.Media(it.data))
      }
    }
  }

  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R = transport.request(command, params)

  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P, timeout: Duration?): R =
    transport.request(command, params, timeout ?: LocalTransport.REQUEST_TIMEOUT)

  override suspend fun <P, R> sequencedRequest(command: RemoteCommand<P, R>, params: P): Pair<R, Int> =
    transport.sequencedRequest(command, params)

  /** A local-only `ui.*` method. */
  suspend fun requestUi(method: String, params: JsonElement, timeout: Duration = LocalTransport.REQUEST_TIMEOUT) {
    transport.request(method, params, IgnoredResult.serializer(), timeout)
  }

  override suspend fun subscribe(agentId: String, on: Boolean) = transport.subscribe(agentId, on)

  override suspend fun disconnect() {
    transport.disconnect()
    transport.close()
  }

  companion object {
    const val PLATFORM_REQUEST = "platform.request"
  }
}
