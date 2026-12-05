package dev.houwert.argus.desktop

import dev.houwert.argus.desktop.host.HostSupervisor
import dev.houwert.argus.kit.net.LocalSockets
import java.io.File

/**
 * Where this app's host lives and how to start it. Dev builds (`:desktop:run`) default to
 * `~/.argus-desktop-dev` and never to `~/.argus`; `ARGUS_ATTACH_HOME` only ever attaches.
 */
object DesktopConfig {
  val isDev: Boolean get() = System.getProperty("argus.dev") == "true"
  val version: String get() = System.getProperty("argus.version") ?: "0.0.0"
  val build: Int get() = System.getProperty("argus.build")?.toIntOrNull() ?: 0
  /** How this copy was installed, for telemetry: `dev`, `appimage`, `deb` or `msi`. */
  val install: String
    get() = when {
      isDev -> "dev"
      !System.getenv("APPIMAGE").isNullOrBlank() -> "appimage"
      dev.houwert.argus.desktop.platform.DesktopShell.isWindows -> "msi"
      else -> "deb"
    }

  /** The update feed this build follows: `latest`, `beta` or `alpha`. */
  val channel: String get() = System.getProperty("argus.channel")?.takeIf { it in setOf("latest", "beta", "alpha") } ?: "latest"

  /** The app's own files (preferences), apart from the host's home: `%APPDATA%\Argus`, `$XDG_CONFIG_HOME/argus`. */
  val dataDir: File
    get() {
      val name = if (isDev) "argus-desktop-dev" else "argus-desktop"
      val home = System.getProperty("user.home")
      val base = when (dev.houwert.argus.desktop.platform.DesktopShell.os) {
        dev.houwert.argus.desktop.platform.DesktopShell.Os.Windows -> System.getenv("APPDATA")?.takeIf { it.isNotBlank() } ?: home
        dev.houwert.argus.desktop.platform.DesktopShell.Os.Mac -> File(home, "Library/Application Support").path
        dev.houwert.argus.desktop.platform.DesktopShell.Os.Linux -> System.getenv("XDG_CONFIG_HOME")?.takeIf { it.isNotBlank() } ?: File(home, ".config").path
      }
      return File(base, name)
    }

  fun hostConfiguration(env: Map<String, String> = System.getenv()): HostSupervisor.Configuration {
    val attachHome = env["ARGUS_ATTACH_HOME"]?.takeIf { it.isNotBlank() }
    val home = File(attachHome ?: env["ARGUS_HOME"]?.takeIf { it.isNotBlank() } ?: defaultHome())
    // Packaged: the staged host under the app's resources (host/node, host/argus-host.js, host/resources).
    val bundled = System.getProperty("compose.application.resources.dir")?.let { File(it, "host") }?.takeIf { File(it, "argus-host.js").exists() }
    val checkout = File(System.getProperty("argus.checkout") ?: ".")
    return HostSupervisor.Configuration(
      node = bundled?.let { File(it, if (LocalSockets.isWindows) "node.exe" else "node") }?.takeIf { it.exists() }?.path ?: "node",
      hostScript = bundled?.let { File(it, "argus-host.js") } ?: File(checkout, "dist-host/argus-host.js"),
      resources = bundled?.let { File(it, "resources") }?.takeIf { it.exists() },
      home = home,
      attachOnly = attachHome != null,
    )
  }

  /** Machine-local caches outside any Argus home (an attach-only app must never write into `~/.argus`). */
  fun cacheDir(env: Map<String, String> = System.getenv(), os: String = System.getProperty("os.name")): File {
    val user = System.getProperty("user.home")
    val name = if (isDev) "Argus Dev" else "Argus"
    return when {
      os.startsWith("Windows") -> File(env["LOCALAPPDATA"] ?: File(user, "AppData/Local").path, name)
      os.startsWith("Mac") -> File(user, "Library/Caches/$name")
      else -> File(env["XDG_CACHE_HOME"]?.takeIf { it.isNotBlank() } ?: File(user, ".cache").path, name.lowercase().replace(' ', '-'))
    }
  }

  private fun defaultHome(): String {
    val user = System.getProperty("user.home")
    return File(user, if (isDev) ".argus-desktop-dev" else ".argus").path
  }
}
