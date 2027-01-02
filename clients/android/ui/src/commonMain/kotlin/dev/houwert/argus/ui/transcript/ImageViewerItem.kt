package dev.houwert.argus.ui.transcript

import dev.houwert.argus.core.images.ChatImage
import kotlin.math.roundToInt

/** A transcript image's bytes and type, for whichever viewer shows it. */
class ImageViewerItem(val imageId: String, image: ChatImage?) {
  val data: ByteArray? = image?.bytes
  val mediaType: String = image?.mediaType ?: "image/png"

  /** A name to save or share it under; ids carry `:` and `/`. A file an agent showed keeps its own name. */
  val fileName: String
    get() {
      if (imageId.startsWith("local:")) {
        imageId.substringAfterLast('/').substringAfterLast('\\').takeIf { it.isNotBlank() }?.let { return it }
      }
      val ext = mediaType.substringAfterLast('/').let { if (it == "jpeg") "jpg" else it }
      return "argus-${imageId.replace(':', '-').replace('/', '-')}.$ext"
    }

  data class Size(val width: Int, val height: Int)

  companion object {
    /** Within [room], never past the image's own size. */
    fun fit(width: Int, height: Int, room: Size): Size {
      if (width <= 0 || height <= 0) return Size(240, 160)
      val scale = minOf(1.0, room.width.toDouble() / width, room.height.toDouble() / height)
      return Size(maxOf(1, (width * scale).roundToInt()), maxOf(1, (height * scale).roundToInt()))
    }
  }
}
