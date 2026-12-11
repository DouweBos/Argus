package dev.houwert.argus.desktopkit.platform

import java.awt.Desktop
import java.io.File
import java.net.URI

/** Opening URLs and files and showing a file in the file manager, per OS. */
object DesktopShell {
  enum class Os { Windows, Mac, Linux }

  val os: Os
    get() = System.getProperty("os.name").orEmpty().let {
      when {
        it.startsWith("Windows") -> Os.Windows
        it.startsWith("Mac") -> Os.Mac
        else -> Os.Linux
      }
    }

  val isWindows: Boolean get() = os == Os.Windows

  /** The command that shows [path] selected in the file manager. */
  fun revealCommand(path: String, on: Os = os): List<String> = when (on) {
    // explorer wants `/select,` and the path as one argument.
    Os.Windows -> listOf("explorer.exe", "/select,$path")
    Os.Mac -> listOf("open", "-R", path)
    Os.Linux -> listOf(
      "dbus-send", "--session", "--print-reply", "--dest=org.freedesktop.FileManager1",
      "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems",
      "array:string:${File(path).toURI()}", "string:",
    )
  }

  /** What opens a URL or a file with its default app when AWT's [Desktop] can't. */
  fun openCommand(target: String, on: Os = os): List<String> = when (on) {
    Os.Windows -> listOf("cmd.exe", "/c", "start", "\"\"", target)
    Os.Mac -> listOf("open", target)
    Os.Linux -> listOf("xdg-open", target)
  }

  fun openUrl(url: String) {
    val uri = runCatching { URI(url) }.getOrNull() ?: return
    if (uri.scheme?.lowercase() !in setOf("http", "https", "mailto")) return
    if (supports(Desktop.Action.BROWSE) && runCatching { Desktop.getDesktop().browse(uri) }.isSuccess) return
    run(openCommand(url))
  }

  fun openPath(path: String) {
    val file = File(path)
    if (!file.exists()) return
    if (supports(Desktop.Action.OPEN) && runCatching { Desktop.getDesktop().open(file) }.isSuccess) return
    run(openCommand(file.path))
  }

  fun reveal(path: String) {
    val file = File(path)
    if (!file.exists()) return
    val revealed = run(revealCommand(file.path))
    // No FileManager1 on this desktop: open the folder instead.
    if (!revealed && os == Os.Linux) run(openCommand(file.parentFile?.path ?: file.path))
  }

  /** Whether [moveToTrash] can work here; many Linux desktops give Java no trash. */
  val canTrash: Boolean get() = supports(Desktop.Action.MOVE_TO_TRASH)

  /** True once [path] is in the OS trash. */
  fun moveToTrash(path: String): Boolean = canTrash && runCatching { Desktop.getDesktop().moveToTrash(File(path)) }.getOrDefault(false)

  private fun supports(action: Desktop.Action) = Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(action)

  private fun run(command: List<String>): Boolean = runCatching {
    ProcessBuilder(command).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start().waitFor() == 0 ||
      command.first() == "explorer.exe" // explorer exits 1 even when it showed the file
  }.getOrDefault(false)
}
