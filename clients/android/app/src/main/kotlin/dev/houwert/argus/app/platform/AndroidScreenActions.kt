package dev.houwert.argus.app.platform

import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import dev.houwert.argus.app.screens.devices.ScreenshotSaver
import dev.houwert.argus.app.screens.files.FileActions
import dev.houwert.argus.app.screens.session.ChatExporter
import dev.houwert.argus.core.stores.ChatExportFormat
import dev.houwert.argus.core.stores.ChatFile
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.core.files.SessionFilePaths
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// What the shared screens ask of Android: the share sheet, another app, Photos.

@Composable
fun rememberAndroidFileActions(): FileActions {
  val context = LocalContext.current
  return remember(context) {
    FileActions(
      deviceNoun = "phone",
      share = { subject, text ->
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_SUBJECT, subject)
        context.startActivity(Intent.createChooser(send, null))
      },
      openWith = { path, bytes -> openWith(context, path, bytes) },
    )
  }
}

/** Shares a chat as a Markdown file, so it can go to Files, Mail or another app; JSON is for a computer. */
@Composable
fun rememberAndroidChatExporter(): ChatExporter {
  val context = LocalContext.current
  return remember(context) {
    ChatExporter("Share chat", Icon.share, "Couldn't share the chat") { fetch ->
      val chat = fetch(ChatExportFormat.markdown)
      val uri = withContext(Dispatchers.IO) { writeExport(context, chat) }
      val send = Intent(Intent.ACTION_SEND)
        .setType("text/markdown")
        .putExtra(Intent.EXTRA_STREAM, uri)
        .putExtra(Intent.EXTRA_SUBJECT, chat.fileName.removeSuffix(".md"))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }
  }
}

/** A fresh cache copy per share; earlier ones go, the share sheet having had its read. */
private fun writeExport(context: Context, chat: ChatFile): Uri {
  val root = File(context.cacheDir, "exports")
  root.listFiles()?.forEach { it.deleteRecursively() }
  val folder = File(root, UUID.randomUUID().toString()).apply { mkdirs() }
  val file = File(folder, chat.fileName.replace('/', '-').ifEmpty { "chat.md" })
  file.writeText(chat.content)
  return FileProvider.getUriForFile(context, "${context.packageName}.argus.camera", file)
}

@Composable
fun rememberPhotosSaver(): ScreenshotSaver {
  val context = LocalContext.current
  return remember(context) { ScreenshotSaver("Save to Photos") { saveToPhotos(context, it) } }
}

/** A private copy shared by content URI with an app that can show it. Null when one took it; otherwise why not. */
private fun openWith(context: Context, path: String, bytes: ByteArray): String? {
  val folder = File(context.cacheDir, "previews/${UUID.randomUUID()}").apply { mkdirs() }
  // Earlier copies go: each open makes a fresh one.
  File(context.cacheDir, "previews").listFiles()?.filter { it != folder }?.forEach { it.deleteRecursively() }
  val file = File(folder, SessionFilePaths.fileName(path).ifEmpty { "document" })
  return try {
    file.writeBytes(bytes)
    // The camera's provider also shares `previews/` from the cache.
    val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.argus.camera", file)
    val extension = file.extension.lowercase()
    val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: "application/octet-stream"
    val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    context.startActivity(Intent.createChooser(view, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    null
  } catch (e: ActivityNotFoundException) {
    "No app on this phone opens this kind of document."
  } catch (e: Exception) {
    "The document couldn't be handed to another app."
  }
}

/** Writes the PNG to Pictures/Argus; no storage permission needed from Android 10. */
private suspend fun saveToPhotos(context: Context, png: ByteArray): Boolean = withContext(Dispatchers.IO) {
  val values = ContentValues().apply {
    put(MediaStore.Images.Media.DISPLAY_NAME, "Argus device ${System.currentTimeMillis()}.png")
    put(MediaStore.Images.Media.MIME_TYPE, "image/png")
    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Argus")
  }
  val resolver = context.contentResolver
  val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
  runCatching { resolver.openOutputStream(uri)?.use { it.write(png) } != null }.getOrDefault(false)
}
