package dev.houwert.argus.desktop.telemetry

import dev.houwert.argus.core.backend.LocalBackend
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The app's events, through its host's `telemetry_capture` as the Mac app does: the host applies
 * the user's consent (nothing beyond the heartbeat in `presence`) and its scrubbers. Events from
 * before the host is up wait, a few dozen at most.
 */
object DesktopTelemetry {
  private var backend: LocalBackend? = null
  private var scope: CoroutineScope? = null
  private val pending = ArrayDeque<DesktopTelemetryEvent>()
  /** What a test or a missing host sees instead. */
  var sink: ((DesktopTelemetryEvent) -> Unit)? = null

  @Synchronized
  fun attach(backend: LocalBackend, scope: CoroutineScope) {
    this.backend = backend
    this.scope = scope
    while (pending.isNotEmpty()) send(pending.removeFirst())
  }

  @Synchronized
  fun detach() {
    backend = null
  }

  @Synchronized
  fun capture(event: DesktopTelemetryEvent) {
    sink?.invoke(event)
    if (backend == null) {
      if (pending.size < MAX_PENDING) pending.addLast(event)
      return
    }
    send(event)
  }

  /** Sent before returning, for the last event before quitting; gives up after a second. */
  suspend fun captureNow(event: DesktopTelemetryEvent) {
    sink?.invoke(event)
    val backend = synchronized(this) { backend } ?: return
    kotlinx.coroutines.withTimeoutOrNull(1_000) { runCatching { backend.requestUi("telemetry_capture", params(event)) } }
  }

  private fun send(event: DesktopTelemetryEvent) {
    val backend = backend ?: return
    val params = params(event)
    scope?.launch { runCatching { backend.requestUi("telemetry_capture", params) } }
  }

  private fun params(event: DesktopTelemetryEvent) = run {
    buildJsonObject {
      put("event", event.name)
      put(
        "props",
        buildJsonObject {
          for ((key, value) in event.properties) {
            when (value) {
              is Boolean -> put(key, value)
              is Number -> put(key, JsonPrimitive(value))
              else -> put(key, value.toString())
            }
          }
        },
      )
    }
  }

  private const val MAX_PENDING = 50
}
