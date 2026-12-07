package dev.houwert.argus.desktopkit.platform

import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import javax.swing.JFileChooser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The system's choose-a-folder dialog; null when cancelled. */
object FolderPicker {
  suspend fun choose(title: String): String? = withContext(Dispatchers.Main) {
    if (DesktopShell.os == DesktopShell.Os.Mac) {
      // AWT's own dialog picks folders on a Mac only behind this switch.
      System.setProperty("apple.awt.fileDialogForDirectories", "true")
      try {
        val dialog = FileDialog(null as Frame?, title, FileDialog.LOAD)
        dialog.isVisible = true
        dialog.file?.let { File(dialog.directory, it).path }
      } finally {
        System.setProperty("apple.awt.fileDialogForDirectories", "false")
      }
    } else {
      val chooser = JFileChooser().apply {
        dialogTitle = title
        fileSelectionMode = JFileChooser.DIRECTORIES_ONLY
        isAcceptAllFileFilterUsed = false
      }
      if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) chooser.selectedFile.path else null
    }
  }
}
