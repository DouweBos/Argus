package dev.houwert.argus.desktopkit

import dev.houwert.argus.desktopkit.platform.DesktopShell
import java.io.File

/** Where an app keeps its own files, per OS, apart from its host's home. */
object AppDirs {
  /** Preferences and state: `%APPDATA%\<name>`, `~/Library/Application Support/<name>`, `$XDG_CONFIG_HOME/<name>`. */
  fun data(name: String, env: Map<String, String> = System.getenv(), os: DesktopShell.Os = DesktopShell.os): File {
    val home = System.getProperty("user.home")
    val base = when (os) {
      DesktopShell.Os.Windows -> env["APPDATA"]?.takeIf { it.isNotBlank() } ?: home
      DesktopShell.Os.Mac -> File(home, "Library/Application Support").path
      DesktopShell.Os.Linux -> env["XDG_CONFIG_HOME"]?.takeIf { it.isNotBlank() } ?: File(home, ".config").path
    }
    return File(base, name)
  }

  /** Machine-local caches: `%LOCALAPPDATA%\<name>`, `~/Library/Caches/<name>`, `$XDG_CACHE_HOME/<name, lower-case, dashed>`. */
  fun cache(name: String, env: Map<String, String> = System.getenv(), os: DesktopShell.Os = DesktopShell.os): File {
    val user = System.getProperty("user.home")
    return when (os) {
      DesktopShell.Os.Windows -> File(env["LOCALAPPDATA"] ?: File(user, "AppData/Local").path, name)
      DesktopShell.Os.Mac -> File(user, "Library/Caches/$name")
      DesktopShell.Os.Linux -> File(env["XDG_CACHE_HOME"]?.takeIf { it.isNotBlank() } ?: File(user, ".cache").path, name.lowercase().replace(' ', '-'))
    }
  }

  /** A host staged into the packaged app's resources (`<resources>/host/<entry>`), or null in a checkout. */
  fun bundledHost(entry: String): BundledHost? {
    val dir = System.getProperty("compose.application.resources.dir")?.let { File(it, "host") } ?: return null
    if (!File(dir, entry).exists()) return null
    val node = File(dir, if (DesktopShell.isWindows) "node.exe" else "node").takeIf { it.exists() }
    return BundledHost(node, File(dir, entry), File(dir, "resources").takeIf { it.exists() })
  }

  data class BundledHost(val node: File?, val script: File, val resources: File?)
}
