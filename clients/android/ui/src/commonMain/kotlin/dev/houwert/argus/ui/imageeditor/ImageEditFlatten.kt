package dev.houwert.argus.ui.imageeditor

import androidx.compose.ui.graphics.ImageBitmap
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.ui.composer.ImageAttachments
import dev.houwert.argus.ui.platform.decodeImage
import dev.houwert.argus.ui.platform.decodeImageBounded
import dev.houwert.argus.ui.platform.encodeImage

/** Bakes edits into the bytes that go out, and draws the composer's edited thumbnail. */
object ImageEditFlatten {
  sealed interface Result {
    data class Sent(val attachment: RemoteImageAttachment) : Result

    /** It couldn't be redrawn and has redactions: the original must not go out instead. */
    data object Withheld : Result
  }

  /**
   * The attachment at full resolution with its edits applied; a JPEG stays a JPEG so a photo
   * stays small, anything else becomes a PNG. An image that can't be redrawn goes out as attached,
   * unless it has redactions.
   */
  fun flatten(attachment: RemoteImageAttachment, edits: ImageEdits): Result {
    if (edits.isEmpty) return Result.Sent(attachment)
    val drawn = runCatching { render(attachment, edits) }.getOrNull()
    return when {
      drawn != null -> Result.Sent(drawn)
      edits.redactions.isEmpty() -> Result.Sent(attachment)
      else -> Result.Withheld
    }
  }

  private fun render(attachment: RemoteImageAttachment, edits: ImageEdits): RemoteImageAttachment? {
    val bytes = ImageAttachments.decode(attachment) ?: return null
    val source = decodeImage(bytes) ?: return null
    val jpeg = attachment.mediaType == "image/jpeg"
    val data = encodeImage(ImageEditRenderer.render(source, edits, drawMarks = true), jpeg) ?: return null
    return ImageAttachments.attachment(data, if (jpeg) "image/jpeg" else "image/png")
  }

  /** The thumbnail: rotated, redacted and cropped, no marks (the count shows beside it). */
  fun preview(attachment: RemoteImageAttachment, edits: ImageEdits, maxSide: Int): ImageBitmap? {
    val bytes = ImageAttachments.decode(attachment) ?: return null
    val source = decodeImageBounded(bytes, maxSide) ?: return null
    if (edits.isEmpty) return source
    return runCatching { ImageEditRenderer.render(source, edits, drawMarks = false) }.getOrNull()
  }
}
