package dev.houwert.argus.core.images

import dev.houwert.argus.kit.net.TransportException
import java.io.ByteArrayOutputStream
import java.util.Base64

/** A refusal past the first piece: the file changed while it was being read. */
private class ChangedWhileReading(val gateway: TransportException.Gateway?) : Exception()

/**
 * A file an agent shows in its message, in pieces. With [held] it revalidates: [held] comes back when
 * the file is unchanged, the new bytes when it isn't. A refusal throws the gateway error.
 */
internal suspend fun fetchLocalImage(fetcher: ChatImageFetcher, agentKey: String, path: String, held: ChatImage?): ChatImage =
  try {
    readLocalImage(fetcher, agentKey, path, held)
  } catch (e: ChangedWhileReading) {
    // Once more from the start, as the file is now.
    try {
      readLocalImage(fetcher, agentKey, path, null)
    } catch (again: ChangedWhileReading) {
      throw again.gateway ?: ChatImageUndecodable("file keeps changing")
    }
  }

private suspend fun readLocalImage(fetcher: ChatImageFetcher, agentKey: String, path: String, held: ChatImage?): ChatImage {
  val out = ByteArrayOutputStream()
  var version = held?.version
  var mediaType = ""
  var total: Long
  do {
    val offset = out.size().toLong()
    val chunk = try {
      fetcher.local(agentKey, path, offset, version)
    } catch (e: TransportException.Gateway) {
      throw if (offset > 0) ChangedWhileReading(e) else e
    }
    if (chunk.unchanged) {
      if (offset == 0L && held != null) return held
      throw ChatImageUndecodable("unchanged without a version")
    }
    if (chunk.offset != offset) throw ChatImageUndecodable("wrong offset")
    if (offset > 0 && chunk.version != version) throw ChangedWhileReading(null)
    version = chunk.version
    total = chunk.totalBytes
    if (total > ChatImageCache.MAX_IMAGE_BYTES) throw ChatImageUndecodable("image too large")
    val piece = decodeBase64(chunk.data)
    if (piece.isEmpty() && out.size() < total) throw ChatImageUndecodable("empty piece")
    if (out.size() + piece.size > total) throw ChatImageUndecodable("longer than said")
    out.write(piece)
    mediaType = chunk.mediaType
  } while (out.size() < total)
  val bytes = out.toByteArray()
  if (bytes.isEmpty()) throw ChatImageUndecodable("empty image")
  return ChatImage(bytes, mediaType.ifEmpty { ChatImage.sniff(bytes) }, version)
}

internal fun decodeBase64(base64: String): ByteArray = try {
  Base64.getDecoder().decode(base64)
} catch (e: IllegalArgumentException) {
  throw ChatImageUndecodable("bad base64")
}
