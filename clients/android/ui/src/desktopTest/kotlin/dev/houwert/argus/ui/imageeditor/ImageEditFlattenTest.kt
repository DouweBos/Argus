package dev.houwert.argus.ui.imageeditor

import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.ui.composer.ImageAttachments
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertSame
import kotlin.test.assertTrue
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.Color
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.Image
import org.jetbrains.skia.Paint
import org.jetbrains.skia.Rect
import org.jetbrains.skia.Surface
import org.junit.Test

class ImageEditFlattenTest {
  /** 200 × 100: the left half red, the right half blue. */
  private fun image(format: EncodedImageFormat = EncodedImageFormat.PNG): ByteArray {
    val surface = Surface.makeRasterN32Premul(200, 100)
    surface.canvas.drawRect(Rect.makeXYWH(0f, 0f, 100f, 100f), Paint().apply { color = Color.RED })
    surface.canvas.drawRect(Rect.makeXYWH(100f, 0f, 100f, 100f), Paint().apply { color = Color.BLUE })
    return surface.makeImageSnapshot().encodeToData(format, 95)!!.bytes
  }

  private fun flatten(edits: ImageEdits, format: EncodedImageFormat = EncodedImageFormat.PNG, type: String = "image/png") =
    assertIs<ImageEditFlatten.Result.Sent>(ImageEditFlatten.flatten(ImageAttachments.attachment(image(format), type), edits)).attachment

  private fun pixels(bytes: ByteArray): Bitmap = Bitmap.makeFromImage(Image.makeFromEncoded(bytes))

  private fun Bitmap.at(x: Int, y: Int) = getColor(x, y)

  @Test
  fun noEditsSendTheOriginalBytes() {
    val attachment = ImageAttachments.attachment(image(), "image/png")
    assertSame(attachment, assertIs<ImageEditFlatten.Result.Sent>(ImageEditFlatten.flatten(attachment, ImageEdits())).attachment)
  }

  @Test
  fun rotationThenCropKeepsFullResolution() {
    // Turned left, the blue right half lands on top: 100 × 200, then the top half kept.
    val sent = flatten(ImageEdits(rotation = 90, crop = EditRect(0.0, 0.0, 1.0, 0.5)))
    val bitmap = pixels(ImageAttachments.decode(sent)!!)
    assertEquals(100, bitmap.width)
    assertEquals(100, bitmap.height)
    assertEquals(Color.BLUE, bitmap.at(50, 50))
  }

  @Test
  fun redactedPixelsAreBlackAndNothingElseIs() {
    val sent = flatten(ImageEdits(redactions = listOf(EditRect(0.0, 0.0, 0.25, 1.0))))
    val bitmap = pixels(ImageAttachments.decode(sent)!!)
    assertEquals(Color.BLACK, bitmap.at(10, 50))
    assertEquals(Color.RED, bitmap.at(75, 50))
  }

  @Test
  fun redactionAppliesBeforeTheCrop() {
    // The redaction straddles the crop's edge: what is kept of it is still black.
    val sent = flatten(ImageEdits(crop = EditRect(0.5, 0.0, 0.5, 1.0), redactions = listOf(EditRect(0.4, 0.0, 0.2, 1.0))))
    val bitmap = pixels(ImageAttachments.decode(sent)!!)
    assertEquals(100, bitmap.width)
    assertEquals(Color.BLACK, bitmap.at(5, 50))
    assertEquals(Color.BLUE, bitmap.at(50, 50))
  }

  @Test
  fun aJpegStaysAJpegAndMarksAreDrawn() {
    val sent = flatten(
      ImageEdits(marks = listOf(ImageMark(ImageMarkKind.Pin, 0.25, 0.5))),
      EncodedImageFormat.JPEG, "image/jpeg",
    )
    assertEquals("image/jpeg", sent.mediaType)
    assertEquals("image/jpeg", ImageAttachments.sniff(ImageAttachments.decode(sent)!!))
    val bitmap = pixels(ImageAttachments.decode(sent)!!)
    // Above the number, inside the badge: the mark colour (#FF2D55), not the red underneath.
    val badge = bitmap.at(50, 42)
    assertTrue(Color.getR(badge) > 0xD0 && Color.getG(badge) < 0x70 && Color.getB(badge) > 0x30, Integer.toHexString(badge))
    // Its number, in white, centred on the point.
    assertTrue(Color.getG(bitmap.at(50, 50)) > 0x90, Integer.toHexString(bitmap.at(50, 50)))
  }

  @Test
  fun aRedactedImageThatCannotBeDecodedIsWithheld() {
    val broken = ImageAttachments.attachment(byteArrayOf(1, 2, 3), "image/png")
    assertIs<ImageEditFlatten.Result.Withheld>(ImageEditFlatten.flatten(broken, ImageEdits(redactions = listOf(EditRect.full))))
    assertSame(
      broken,
      assertIs<ImageEditFlatten.Result.Sent>(ImageEditFlatten.flatten(broken, ImageEdits(rotation = 90))).attachment,
    )
  }
}
