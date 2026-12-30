package dev.houwert.argus.core.images

import dev.houwert.argus.kit.protocol.generated.RemoteImageRef
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockImage
import java.util.Base64

/**
 * A transcript image as the computer describes it. [sha256], [bytes] and the size come from hosts
 * that keep images by reference; without a sha256 the image is fetched by [imageId] instead.
 */
data class ChatImageRef(
  val imageId: String,
  val mediaType: String? = null,
  val sha256: String? = null,
  val bytes: Long? = null,
  val width: Int? = null,
  val height: Int? = null,
) {
  /** Width over height, when the computer said both. */
  val aspectRatio: Float?
    get() {
      val w = width ?: return null
      val h = height ?: return null
      return if (w > 0 && h > 0) w.toFloat() / h else null
    }

  /** The sha256 when it is one; anything else is fetched by id. */
  val validSha256: String? get() = sha256?.takeIf(ChatImageCache::isValidSha256)

  companion object {
    fun of(ref: RemoteImageRef) =
      ChatImageRef(ref.imageId, ref.mediaType, ref.sha256, ref.bytes, ref.width?.toInt(), ref.height?.toInt())

    fun of(block: RemoteToolResultBlockImage) =
      ChatImageRef(block.imageId, block.mediaType, block.sha256, block.bytes, block.width?.toInt(), block.height?.toInt())
  }
}

/** An image's bytes and type. */
class ChatImage(val bytes: ByteArray, val mediaType: String) {
  companion object {
    /** `data:<mime>;base64,…`; a bare `…,<base64>` reads as PNG. */
    fun fromDataUri(uri: String): ChatImage? {
      val comma = uri.indexOf(',').takeIf { it >= 0 } ?: return null
      val data = runCatching { Base64.getDecoder().decode(uri.substring(comma + 1)) }.getOrNull() ?: return null
      val header = if (uri.startsWith("data:")) uri.substring(5, comma) else ""
      return ChatImage(data, header.substringBefore(';').takeIf { '/' in it } ?: "image/png")
    }

    /** The type from the file's first bytes, for a disk hit whose ref didn't say. */
    fun sniff(bytes: ByteArray): String {
      fun at(i: Int) = bytes.getOrNull(i)?.toInt()?.and(0xFF)
      return when {
        at(0) == 0x89 && at(1) == 0x50 && at(2) == 0x4E && at(3) == 0x47 -> "image/png"
        at(0) == 0xFF && at(1) == 0xD8 -> "image/jpeg"
        at(0) == 0x47 && at(1) == 0x49 && at(2) == 0x46 -> "image/gif"
        bytes.size >= 12 && String(bytes, 8, 4, Charsets.US_ASCII) == "WEBP" -> "image/webp"
        else -> "image/png"
      }
    }
  }
}

/** What a transcript image shows. [Idle] is not asked for yet, or dropped from memory since. */
sealed interface ChatImageState {
  data object Idle : ChatImageState
  data object Loading : ChatImageState
  class Loaded(val image: ChatImage) : ChatImageState
  /** [reason] is null when the computer refused it (gone, or not a valid image). */
  data class Failed(val reason: ChatImageFailure.Reason?) : ChatImageState
}

/** A fetch that failed where the computer couldn't see it, for telemetry. */
data class ChatImageFailure(val reason: Reason, val retry: Boolean, val sizeBucket: String) {
  enum class Reason(val wire: String) { Timeout("timeout"), Connection("connection"), Decode("decode") }

  companion object {
    fun sizeBucket(bytes: Long?): String = when {
      bytes == null -> "unknown"
      bytes < 1_000_000 -> "under_1mb"
      bytes <= 5_000_000 -> "1_5mb"
      else -> "over_5mb"
    }
  }
}

/** The bytes came back unreadable: bad base64, an empty piece, or not an image. */
class ChatImageUndecodable(message: String) : Exception(message)

/** How [ChatImageCache] reaches the computer; the store's goes through its backend. */
interface ChatImageFetcher {
  /** `agents.chat_image`: the blob [sha256] from [offset], base64, at most a few MiB per call. */
  suspend fun chunk(agentKey: String, sha256: String, offset: Long): Chunk

  /** `agents.image` / `agents.stopped_image`: the whole image by its transcript id. */
  suspend fun byId(agentKey: String, imageId: String): Encoded

  class Chunk(val data: String, val mediaType: String, val totalBytes: Long)

  class Encoded(val data: String, val mediaType: String)
}
