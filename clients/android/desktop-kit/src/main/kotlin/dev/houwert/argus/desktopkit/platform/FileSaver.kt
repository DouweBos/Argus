package dev.houwert.argus.desktopkit.platform

import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The system's save dialog with a choice of formats, and a write that never leaves half a file. */
object FileSaver {
  /** A format the dialog offers, e.g. `Format("Markdown", "md")`. */
  data class Format(val label: String, val extension: String)

  data class Choice(val path: String, val format: Format)

  /** Null when cancelled. The chosen format follows the filter picked, or on a Mac the extension typed. */
  suspend fun choose(title: String, fileName: String, formats: List<Format>, initial: Format): Choice? = withContext(Dispatchers.Main) {
    val base = fileName.substringBeforeLast('.', fileName)
    if (DesktopShell.os == DesktopShell.Os.Mac) {
      // AWT's Mac dialog has no format popup; the extension typed picks one.
      val dialog = FileDialog(null as Frame?, title, FileDialog.SAVE)
      dialog.file = "$base.${initial.extension}"
      dialog.isVisible = true
      val name = dialog.file ?: return@withContext null
      val format = formats.firstOrNull { name.endsWith(".${it.extension}", ignoreCase = true) } ?: initial
      Choice(withExtension(File(dialog.directory, name).path, format, formats), format)
    } else {
      val filters = formats.associateWith { FileNameExtensionFilter("${it.label} (.${it.extension})", it.extension) }
      val chooser = JFileChooser().apply {
        dialogTitle = title
        isAcceptAllFileFilterUsed = false
        filters.values.forEach(::addChoosableFileFilter)
        fileFilter = filters.getValue(initial)
        selectedFile = File("$base.${initial.extension}")
      }
      // Switching formats renames the suggestion's extension, as the Mac's popup does.
      chooser.addPropertyChangeListener(JFileChooser.FILE_FILTER_CHANGED_PROPERTY) {
        val format = filters.entries.firstOrNull { it.value == chooser.fileFilter }?.key ?: return@addPropertyChangeListener
        val typed = (chooser.ui as? javax.swing.plaf.basic.BasicFileChooserUI)?.fileName ?: chooser.selectedFile?.name ?: return@addPropertyChangeListener
        chooser.selectedFile = File(withExtension(typed, format, formats))
      }
      if (chooser.showSaveDialog(null) != JFileChooser.APPROVE_OPTION) return@withContext null
      val format = filters.entries.firstOrNull { it.value == chooser.fileFilter }?.key ?: initial
      Choice(withExtension(chooser.selectedFile.path, format, formats), format)
    }
  }

  /** Writes beside the destination, then moves it into place. */
  suspend fun write(path: String, content: String) = withContext(Dispatchers.IO) {
    val target = File(path).toPath()
    val temp = Files.createTempFile(target.toAbsolutePath().parent, ".${target.fileName}", ".tmp")
    try {
      Files.writeString(temp, content)
      try {
        Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
      } catch (e: java.nio.file.AtomicMoveNotSupportedException) {
        Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING)
      }
    } finally {
      Files.deleteIfExists(temp)
    }
  }

  /** Swaps another offered format's extension for [format]'s; any other name gets it appended. */
  private fun withExtension(path: String, format: Format, formats: List<Format>): String {
    if (path.endsWith(".${format.extension}", ignoreCase = true)) return path
    val other = formats.firstOrNull { path.endsWith(".${it.extension}", ignoreCase = true) }
    return (if (other != null) path.dropLast(other.extension.length + 1) else path) + ".${format.extension}"
  }
}
