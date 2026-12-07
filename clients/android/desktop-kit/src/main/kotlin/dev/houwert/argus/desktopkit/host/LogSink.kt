package dev.houwert.argus.desktopkit.host

import java.io.File

/** Appends host output to a log file, rolling it to `.1` past [maxBytes]. */
class LogSink(private val file: File, private val maxBytes: Long) {
  init {
    file.parentFile?.mkdirs()
  }

  @Synchronized
  fun write(bytes: ByteArray) {
    if (file.exists() && file.length() + bytes.size > maxBytes) {
      val rolled = File(file.path + ".1")
      rolled.delete()
      file.renameTo(rolled)
    }
    runCatching { file.appendBytes(bytes) }
  }
}
