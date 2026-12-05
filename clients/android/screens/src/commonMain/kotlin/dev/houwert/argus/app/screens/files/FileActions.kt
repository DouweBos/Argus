package dev.houwert.argus.app.screens.files

/** What the file screen asks of the app around it: the phone's share sheet and "open with", or the desktop's. */
class FileActions(
  /** What the screen calls the device it runs on, in "This phone can't preview it here". */
  val deviceNoun: String = "phone",
  /** The platform's share sheet for a file's text; null where there is none (Copy Contents covers it). */
  val share: ((subject: String, text: String) -> Unit)? = null,
  /** Hands a read-only copy to another app; null when one took it, otherwise why not. */
  val openWith: (path: String, bytes: ByteArray) -> String? = { _, _ -> "Nothing here can open this kind of document." },
)
