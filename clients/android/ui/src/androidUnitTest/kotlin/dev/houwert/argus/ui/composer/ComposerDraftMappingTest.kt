package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ComposerDraftMappingTest {
  @Test fun `a pending image and its edits survive the shared draft`() {
    val edits = ImageEdits(
      rotation = 90,
      crop = EditRect(0.1, 0.1, 0.8, 0.8),
      marks = listOf(ImageMark(ImageMarkKind.Arrow, 0.2, 0.3, 0.1, -0.1, "here")),
      strokes = listOf(ImageStroke(listOf(EditPoint(0.1, 0.2), EditPoint(0.3, 0.4)))),
      redactions = listOf(EditRect(0.0, 0.0, 0.1, 0.1)),
    )
    val image = PendingImage(RemoteImageAttachment("AAEC", "image/png"), edits = edits)
    assertEquals(image, image.toDraftImage().toPending())
    assertEquals(image.id, image.id.lowercase())
  }

  @Test fun `an untouched image carries no edits`() {
    assertNull(PendingImage(RemoteImageAttachment("AAEC", "image/png")).toDraftImage().edits)
  }

  @Test fun `a picked element survives the shared draft, note and crop included`() {
    val element = PickedElement(PickedElement.Source.Device, "Button", "<Button>", RemoteImageAttachment("AAEC", "image/jpeg"), note = "bigger")
    assertEquals(element, element.toDraftElement().toPicked())
    val plain = PickedElement(PickedElement.Source.Browser, "a.link", "<a>", null)
    assertEquals(plain, plain.toDraftElement().toPicked())
    assertEquals("browser", plain.toDraftElement().source.rawValue)
  }
}
