package dev.houwert.argus.desktopkit.platform

import dev.houwert.argus.core.backend.LocalBackend
import dev.houwert.argus.kit.protocol.EventEnvelope
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.PlatformRequest
import dev.houwert.argus.kit.protocol.generated.PlatformRequestKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The app's half of platform delegation: the host asks (`platform.request`) for what only a
 * window can do, and hears back about focus and banners being clicked (`ui.state`,
 * `ui.notification_action`).
 */
class PlatformBridge(
  private val scope: CoroutineScope,
  /** The title of a banner the host sends without one. */
  private val appName: String,
  /** Shows a banner; calls back with the button pressed, or null for a click on the banner. */
  private val notifier: Notifier,
  /** Brings the main window forward. */
  var focusWindow: () -> Unit = {},
  /** Closes the device popout keyed `platform:deviceKey`. */
  var closeDevicePopout: (String) -> Unit = {},
  private val shell: Shell = Shell.System,
  /** Dev builds: log what would open outside the app instead of opening it. */
  private val dryOpen: Boolean = false,
) {
  /** `platform` answers the host's own asks; `viewer`, a window on another app's host, only its own. */
  enum class Role(val wire: String) { Platform("platform"), Viewer("viewer") }

  fun interface Notifier {
    fun show(title: String, body: String, critical: Boolean, actions: List<String>, answer: (Int?) -> Unit)
  }

  interface Shell {
    fun openUrl(url: String)
    fun openPath(path: String)
    fun reveal(path: String)

    object System : Shell {
      override fun openUrl(url: String) = DesktopShell.openUrl(url)
      override fun openPath(path: String) = DesktopShell.openPath(path)
      override fun reveal(path: String) = DesktopShell.reveal(path)
    }
  }

  private var backend: LocalBackend? = null
  private var foreground = false

  var role: Role = Role.Platform
    set(value) {
      if (field == value) return
      field = value
      reportState()
    }

  /** A fresh connection: the host knows nothing about our window yet. */
  fun attach(backend: LocalBackend) {
    this.backend = backend
    reportState()
  }

  fun detach() {
    backend = null
  }

  /** Keep the computer awake while this app's own host runs: agents stop when it sleeps. Windows only for now. */
  fun keepAwake(hold: Boolean) {
    if (DesktopShell.isWindows) WindowsApi.KeepAwake.set(hold)
  }

  fun reportForeground(isForeground: Boolean) {
    foreground = isForeground
    reportState()
  }

  private fun reportState() {
    val backend = backend ?: return
    val params = buildJsonObject {
      put("foreground", foreground)
      put("role", role.wire)
    }
    scope.launch { runCatching { backend.requestUi("ui.state", params) } }
  }

  fun handle(envelope: EventEnvelope) {
    if (envelope.event != LocalBackend.PLATFORM_REQUEST) return
    val request = runCatching { ProtocolJson.decode(PlatformRequest.serializer(), envelope.payload) }.getOrNull() ?: return
    val opensOutside = request.kind in setOf(PlatformRequestKind.openExternal, PlatformRequestKind.openPath, PlatformRequestKind.revealInFinder)
    if (opensOutside && dryOpen) {
      println("[desktop] dry-open ${request.kind} ${request.path ?: request.url ?: ""}")
      return
    }
    when (request.kind) {
      PlatformRequestKind.notify -> notify(request)
      PlatformRequestKind.openExternal -> request.url?.let { offMain { shell.openUrl(it) } }
      PlatformRequestKind.openPath -> request.path?.let { offMain { shell.openPath(it) } }
      PlatformRequestKind.revealInFinder -> request.path?.let { offMain { shell.reveal(it) } }
      PlatformRequestKind.focusUi -> focusWindow()
      PlatformRequestKind.closeDevicePopout -> request.key?.let(closeDevicePopout)
      // Mac-only preferences: nothing here to set.
      else -> Unit
    }
  }

  private fun offMain(block: () -> Unit) {
    scope.launch(Dispatchers.IO) { block() }
  }

  private fun notify(request: PlatformRequest) {
    val id = request.id ?: return
    notifier.show(request.title ?: appName, request.body.orEmpty(), request.urgency?.rawValue == "critical", request.actions.orEmpty()) { action ->
      answer(id, action)
    }
  }

  private fun answer(id: String, action: Int?) {
    val backend = backend ?: return
    val params = buildJsonObject {
      put("id", id)
      if (action == null) put("action", JsonNull) else put("action", action)
    }
    scope.launch { runCatching { backend.requestUi("ui.notification_action", params) } }
  }
}
