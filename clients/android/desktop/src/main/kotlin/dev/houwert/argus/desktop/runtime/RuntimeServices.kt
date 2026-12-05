package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.core.devices.RuntimeStreamHub
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.terminals.TerminalsStore
import dev.houwert.argus.desktop.runtime.browser.BrowserState
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.app.navigation.Route
import java.util.WeakHashMap
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.MainScope

/** The runtime panel's per-host state: terminals, the shared media streams and the browser's, made once per [HostStore]. */
class RuntimeServices private constructor(val host: HostStore) {
  private val scope = MainScope()
  val terminals = TerminalsStore(scope) { host.backend }
  val streams = RuntimeStreamHub(host)
  val browser = BrowserState()

  private val _devicePicks = MutableStateFlow<Map<String, Route.Device>>(emptyMap())
  /** The device each session's panel shows, kept while its tab is away. */
  val devicePicks: StateFlow<Map<String, Route.Device>> = _devicePicks.asStateFlow()

  fun pickDevice(key: String, device: Route.Device?) {
    _devicePicks.update { if (device == null) it - key else it + (key to device) }
  }

  init {
    terminals.bind(host)
  }

  fun session(sessionId: String): RemoteSession? = host.sessionsByRepo.value.values.flatten().firstOrNull { it.id == sessionId }

  companion object {
    private val byHost = WeakHashMap<HostStore, RuntimeServices>()

    fun of(host: HostStore): RuntimeServices = synchronized(byHost) { byHost.getOrPut(host) { RuntimeServices(host) } }
  }
}
