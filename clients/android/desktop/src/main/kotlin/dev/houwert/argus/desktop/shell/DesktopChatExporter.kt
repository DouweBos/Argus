package dev.houwert.argus.desktop.shell

import dev.houwert.argus.app.screens.session.ChatExporter
import dev.houwert.argus.core.stores.ChatExportFormat
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktopkit.platform.FileSaver
import dev.houwert.argus.ui.icons.Icon
import java.util.prefs.Preferences

private val markdown = FileSaver.Format("Markdown", "md")
private val json = FileSaver.Format("JSON", "json")

/** Export Chat: the save dialog with a Markdown / JSON choice, the last one remembered. */
internal fun desktopChatExporter(): ChatExporter = ChatExporter("Export Chat", Icon.download, "Couldn't export the chat") { fetch ->
  val prefs = runCatching { Preferences.userRoot().node(DesktopConfig.CHAT_EXPORT_PREFS_NODE) }.getOrNull()
  val last = if (prefs?.get(FORMAT_KEY, null) == json.extension) json else markdown
  // Fetched first for its file name, which comes from the chat's title.
  var chat = fetch(wireFormat(last))
  val choice = FileSaver.choose("Export Chat", chat.fileName, listOf(markdown, json), last) ?: return@ChatExporter
  prefs?.put(FORMAT_KEY, choice.format.extension)
  if (choice.format != last) chat = fetch(wireFormat(choice.format))
  FileSaver.write(choice.path, chat.content)
}

private fun wireFormat(format: FileSaver.Format) = if (format == json) ChatExportFormat.json else ChatExportFormat.markdown

private const val FORMAT_KEY = "format"
