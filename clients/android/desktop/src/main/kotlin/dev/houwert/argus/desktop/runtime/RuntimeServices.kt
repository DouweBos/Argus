package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.core.devices.RuntimeStreamHub
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.terminals.TerminalsStore.ProjectConfig
import dev.houwert.argus.core.terminals.TerminalsStore
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktopkit.browser.BrowserProject
import dev.houwert.argus.desktopkit.browser.BrowserState
import dev.houwert.argus.desktopkit.devices.DevicePicks
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import java.util.WeakHashMap
import kotlinx.coroutines.MainScope

/** The runtime panel's per-host state: terminals, the shared media streams and the browser's, made once per [HostStore]. */
class RuntimeServices private constructor(val host: HostStore) {
  private val scope = MainScope()
  val terminals = TerminalsStore(scope) { host.backend }
  val streams = RuntimeStreamHub(host)
  val browser = BrowserState(DesktopConfig.RUNTIME_PREFS_NODE)
  val devicePicks = DevicePicks()

  init {
    terminals.bind(host)
  }

  fun session(sessionId: String): RemoteSession? = host.sessionsByRepo.value.values.flatten().firstOrNull { it.id == sessionId }

  /** The browser's start URL and viewports from the repo's `.argus.json`, loaded first. */
  suspend fun loadBrowserProject(repoRoot: String?): BrowserProject? {
    repoRoot ?: return null
    terminals.loadConfig(repoRoot)
    return terminals.configByRepo.value[repoRoot]?.let(::browserProject)
  }

  companion object {
    fun browserProject(config: ProjectConfig) = BrowserProject(config.browserUrl, config.browserPresets)

    private val byHost = WeakHashMap<HostStore, RuntimeServices>()

    fun of(host: HostStore): RuntimeServices = synchronized(byHost) { byHost.getOrPut(host) { RuntimeServices(host) } }
  }
}
