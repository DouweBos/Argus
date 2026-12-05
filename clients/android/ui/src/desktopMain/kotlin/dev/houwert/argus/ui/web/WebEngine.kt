package dev.houwert.argus.ui.web

import dev.datlag.kcef.KCEF
import dev.datlag.kcef.KCEFBuilder
import dev.datlag.kcef.KCEFClient
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The embedded Chromium (JCEF through KCEF) behind every desktop web view. Its runtime is
 * downloaded on first use into [installDir], so the installer stays small; until then views show
 * [WebEngineGate]'s progress.
 */
object WebEngine {
  sealed interface State {
    data object Idle : State
    /** [progress] 0–1 while downloading, null while unpacking or starting. */
    data class Installing(val progress: Float?) : State
    data object Ready : State
    data class Failed(val message: String) : State
  }

  /** The JetBrains Runtime release whose JCEF build KCEF downloads; JDK 17, as the app runs on. */
  private const val RUNTIME = "jbr-release-17.0.14b1367.22"

  private val _state = MutableStateFlow<State>(State.Idle)
  val state: StateFlow<State> = _state.asStateFlow()

  /** Where the runtime lives; the app sets it under its home before the first view. */
  @Volatile var installDir: File = File(System.getProperty("java.io.tmpdir"), "argus-web-engine")

  /** Told once the runtime is installed or fails, for the app's telemetry. */
  @Volatile var onInstalled: ((downloaded: Boolean, failed: Boolean) -> Unit)? = null

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

  /** Idempotent; a failed start is retried by calling it again. */
  fun start() {
    val current = _state.value
    if (current is State.Installing || current == State.Ready) return
    unsupportedReason()?.let { return fail(it) }
    _state.value = State.Installing(null)
    scope.launch {
      var downloaded = false
      runCatching {
        KCEF.init(
          builder = {
            val bundle = File(installDir, "bundle-$RUNTIME")
            installDir(bundle)
            // Pinned: the latest runtime's layout and JCEF needn't match the bundled KCEF classes.
            download { github { release(RUNTIME) } }
            progress(
              object : KCEFBuilder.InitProgress {
                override fun downloading(progress: Float) {
                  downloaded = true
                  _state.value = State.Installing((progress / 100f).coerceIn(0f, 1f))
                }

                override fun extracting() { _state.value = State.Installing(null) }

                override fun initialized() { _state.value = State.Ready }
              },
            )
            settings {
              cachePath = File(installDir, "cache").absolutePath
              // Pages may not keep anything between runs except an Artifact's sign-in cookie.
              persistSessionCookies = true
              // Mermaid draws in an off-screen page.
              windowlessRenderingEnabled = true
            }
          },
          onError = { error -> fail(error?.message ?: "The web view couldn't start.") },
          onRestartRequired = { fail("Restart Argus to finish setting up the web view.") },
        )
      }.onFailure { fail(it.message ?: "The web view couldn't start.") }
      onInstalled?.invoke(downloaded, _state.value is State.Failed)
    }
  }

  /**
   * On a Mac (development only; the app ships for Windows and Linux) JCEF loads Chromium from
   * beside the running JDK, so only a JetBrains Runtime built with JCEF can host it; any other
   * crashes the JVM in native code. Null when this runtime can.
   */
  internal fun unsupportedReason(os: String = System.getProperty("os.name"), javaHome: String = System.getProperty("java.home")): String? {
    if (!os.startsWith("Mac")) return null
    val framework = File(javaHome, "../Frameworks/Chromium Embedded Framework.framework")
    return if (framework.exists()) null else "On a Mac the web view needs a JetBrains Runtime with JCEF to run Argus on."
  }

  private fun fail(message: String) {
    _state.value = State.Failed(message)
  }

  /** A new client once the runtime is up; each view owns its client and disposes it. */
  suspend fun newClient(): KCEFClient {
    start()
    state.first { it == State.Ready || it is State.Failed }
    (state.value as? State.Failed)?.let { throw IllegalStateException(it.message) }
    return withContext(Dispatchers.IO) { KCEF.newClient() }
  }

  /** On quit: Chromium's helper processes don't outlive the app. */
  fun shutdown() {
    if (_state.value == State.Ready) runCatching { KCEF.disposeBlocking() }
  }
}
