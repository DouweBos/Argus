package dev.houwert.argus.desktop

import dev.houwert.argus.desktopkit.AppDirs
import dev.houwert.argus.desktopkit.host.HostProfile
import dev.houwert.argus.desktopkit.host.HostSupervisor
import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.desktopkit.update.UpdateFeed
import java.io.File

/**
 * Where this app's host lives and how to start it. Dev builds (`:desktop:run`) default to
 * `~/.argus-desktop-dev` and never to `~/.argus`; `ARGUS_ATTACH_HOME` only ever attaches.
 */
object DesktopConfig {
  const val APP_NAME = "Argus"
  const val UPDATES_URL = "https://argus.houwert.dev/updates"
  /** Where the session browser opens when its project sets no `browserUrl`. */
  const val BROWSER_FALLBACK_URL = "https://argus.houwert.dev"
  /** The user-preferences nodes the window and the browser's viewport persist in. */
  const val WINDOW_PREFS_NODE = "dev/houwert/argus/desktop/window"
  const val RUNTIME_PREFS_NODE = "dev/houwert/argus/desktop/runtime"
  /** The format Export Chat last saved in. */
  const val CHAT_EXPORT_PREFS_NODE = "dev/houwert/argus/desktop/chatExport"

  val isDev: Boolean get() = System.getProperty("argus.dev") == "true"
  val version: String get() = System.getProperty("argus.version") ?: "0.0.0"
  val build: Int get() = System.getProperty("argus.build")?.toIntOrNull() ?: 0
  /** How this copy was installed, for telemetry: `dev`, `appimage`, `deb` or `msi`. */
  val install: String
    get() = when {
      isDev -> "dev"
      !System.getenv("APPIMAGE").isNullOrBlank() -> "appimage"
      DesktopShell.isWindows -> "msi"
      else -> "deb"
    }

  /** The update feed this build follows: `latest`, `beta` or `alpha`. */
  val channel: String get() = System.getProperty("argus.channel")?.takeIf { it in setOf("latest", "beta", "alpha") } ?: "latest"
  val feedUrl: String get() = UpdateFeed.url(UPDATES_URL, channel)

  /** Logs what would open outside the app instead of opening it. */
  val dryOpen: Boolean get() = System.getenv("ARGUS_DEV_DRY_OPEN") != null

  /** The app's own files (preferences), apart from the host's home: `%APPDATA%\Argus`, `$XDG_CONFIG_HOME/argus`. */
  val dataDir: File get() = AppDirs.data(if (isDev) "argus-desktop-dev" else "argus-desktop")

  /** How Argus's host is started and named. */
  val hostProfile = HostProfile(
    displayName = "Argus host",
    homeVariable = "ARGUS_HOME",
    resourcesVariable = "ARGUS_RESOURCES",
    // Node's ~4 GB default heap OOM-crashed long-running hosts.
    nodeArguments = listOf("--max-old-space-size=8192"),
    hostArguments = listOf("--desktop"),
    // What `--desktop` records in `host.lock`: "mac" today, "desktop" once the host tells them apart.
    lockOwners = setOf("mac", "desktop"),
  )

  fun hostConfiguration(env: Map<String, String> = System.getenv()): HostSupervisor.Configuration {
    val attachHome = env["ARGUS_ATTACH_HOME"]?.takeIf { it.isNotBlank() }
    val home = File(attachHome ?: env["ARGUS_HOME"]?.takeIf { it.isNotBlank() } ?: defaultHome())
    // Packaged: the staged host under the app's resources (host/node, host/argus-host.js, host/resources).
    val bundled = AppDirs.bundledHost("argus-host.js")
    val checkout = File(System.getProperty("argus.checkout") ?: ".")
    return HostSupervisor.Configuration(
      node = bundled?.node?.path ?: "node",
      hostScript = bundled?.script ?: File(checkout, "dist-host/argus-host.js"),
      resources = bundled?.resources,
      home = home,
      profile = hostProfile,
      attachOnly = attachHome != null,
    )
  }

  /** Machine-local caches outside any Argus home (an attach-only app must never write into `~/.argus`). */
  fun cacheDir(): File = AppDirs.cache(if (isDev) "Argus Dev" else "Argus")

  private fun defaultHome(): String {
    val user = System.getProperty("user.home")
    return File(user, if (isDev) ".argus-desktop-dev" else ".argus").path
  }
}
