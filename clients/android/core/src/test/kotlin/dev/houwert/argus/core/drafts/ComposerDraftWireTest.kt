package dev.houwert.argus.core.drafts

import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImageEdits
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

class ComposerDraftWireTest {
  private val edits = ImageEdits(
    rotation = 270,
    crop = EditRect(0.1, 0.2, 0.5, 0.6),
    marks = listOf(
      ImageMark(ImageMarkKind.Pin, 0.3, 0.4, note = "here", id = "m1"),
      ImageMark(ImageMarkKind.Box, 0.1, 0.1, 0.2, 0.3, "", "m2"),
      ImageMark(ImageMarkKind.Arrow, 0.5, 0.5, -0.2, 0.1, "this way", "m3"),
    ),
    strokes = listOf(ImageStroke(listOf(EditPoint(0.0, 0.0), EditPoint(0.25, 0.75)), "s1")),
    redactions = listOf(EditRect(0.0, 0.9, 1.0, 0.1)),
  )

  @Test fun `an image's edits survive the round trip through the wire`() {
    assertEquals(edits, ImageEdits.fromWire(edits.toWire()))
    val json = ProtocolJson.json.encodeToString(ComposerDraftImageEdits.serializer(), edits.toWire())
    assertEquals(edits, ImageEdits.fromWire(ProtocolJson.json.decodeFromString(ComposerDraftImageEdits.serializer(), json)))
  }

  @Test fun `an untouched image sends no edits and none reads as untouched`() {
    assertNull(ImageEdits().toWireOrNull())
    assertEquals(ImageEdits(), ImageEdits.fromWire(null))
    assertEquals(edits.toWire(), edits.toWireOrNull())
  }

  @Test fun `the wire names a mark's kind as the other clients do`() {
    assertEquals(listOf("pin", "box", "arrow"), edits.toWire().marks.map { it.kind.rawValue })
    assertNull(edits.copy(crop = null).toWire().crop)
  }
}
