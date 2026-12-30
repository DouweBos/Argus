package dev.houwert.argus.ui.composer

import java.awt.FileDialog
import java.awt.Frame
import java.awt.Image
import java.awt.Toolkit
import java.awt.datatransfer.DataFlavor
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URI
import javax.imageio.ImageIO
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Files and images reaching the composer from the desktop: the file dialog, a drop, the clipboard. */
internal object DesktopAttachments {
  /** What a set of files becomes: images for the image path, the rest uploaded into the session. */
  class Split(val images: List<PendingImage>, val files: List<PickedFile>) {
    val isEmpty: Boolean get() = images.isEmpty() && files.isEmpty()
  }

  /** The system's open dialog, several files at once; empty when cancelled. */
  suspend fun choose(title: String = "Attach Files"): List<File> = withContext(Dispatchers.Main) {
    val dialog = FileDialog(null as Frame?, title, FileDialog.LOAD).apply { isMultipleMode = true }
    dialog.isVisible = true
    dialog.files.orEmpty().toList()
  }

  suspend fun split(files: List<File>): Split = withContext(Dispatchers.IO) {
    val images = mutableListOf<PendingImage>()
    val others = mutableListOf<PickedFile>()
    for (file in files.filter { it.isFile }) {
      val image = if (isImageName(file.name)) runCatching { ImageAttachments.pending(file.readBytes()) }.getOrNull() else null
      if (image != null) images += image else others += picked(file)
    }
    Split(images, others)
  }

  private fun picked(file: File): PickedFile {
    val video = if (PendingFile.isVideoName(file.name)) DesktopVideoPreview.read(file) else null
    return PickedFile(file.name, file.length(), video, file.absolutePath) { runCatching { file.readBytes() }.getOrNull() }
  }

  /** `file:` URIs from a drop. */
  fun filesFromUris(uris: List<String>): List<File> = uris.mapNotNull { runCatching { File(URI(it)) }.getOrNull() }

  /**
   * An image or files on the clipboard, for Ctrl/Cmd+V; null when it holds only text, which the
   * field pastes itself.
   */
  suspend fun fromClipboard(): Split? = withContext(Dispatchers.IO) {
    val clipboard = runCatching { Toolkit.getDefaultToolkit().systemClipboard }.getOrNull() ?: return@withContext null
    runCatching {
      when {
        clipboard.isDataFlavorAvailable(DataFlavor.javaFileListFlavor) -> {
          @Suppress("UNCHECKED_CAST")
          val files = clipboard.getData(DataFlavor.javaFileListFlavor) as List<File>
          split(files).takeIf { !it.isEmpty }
        }
        clipboard.isDataFlavorAvailable(DataFlavor.imageFlavor) -> {
          val image = clipboard.getData(DataFlavor.imageFlavor) as Image
          png(image)?.let(ImageAttachments::pending)?.let { Split(listOf(it), emptyList()) }
        }
        else -> null
      }
    }.getOrNull()
  }

  fun isImageName(name: String): Boolean = name.substringAfterLast('.', "").lowercase() in IMAGE_EXTENSIONS

  private fun png(image: Image): ByteArray? {
    val width = image.getWidth(null).takeIf { it > 0 } ?: return null
    val height = image.getHeight(null).takeIf { it > 0 } ?: return null
    val buffered = image as? BufferedImage ?: BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB).also {
      val graphics = it.createGraphics()
      graphics.drawImage(image, 0, 0, null)
      graphics.dispose()
    }
    return ByteArrayOutputStream().use { out -> if (ImageIO.write(buffered, "png", out)) out.toByteArray() else null }
  }

  private val IMAGE_EXTENSIONS = setOf("png", "jpg", "jpeg", "gif", "webp", "bmp", "heic")
}
