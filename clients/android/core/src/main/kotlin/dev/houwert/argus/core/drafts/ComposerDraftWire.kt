package dev.houwert.argus.core.drafts

import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImageEdits
import dev.houwert.argus.kit.protocol.generated.ComposerDraftMark
import dev.houwert.argus.kit.protocol.generated.ComposerDraftMarkKind
import dev.houwert.argus.kit.protocol.generated.ComposerDraftPoint
import dev.houwert.argus.kit.protocol.generated.ComposerDraftRect
import dev.houwert.argus.kit.protocol.generated.ComposerDraftStroke

/** [ImageEdits] as the shared draft carries them; [fromWire] takes them back losslessly. */
fun ImageEdits.toWire(): ComposerDraftImageEdits = ComposerDraftImageEdits(
  rotation = rotation.toLong(),
  crop = crop?.toWire(),
  marks = marks.map { ComposerDraftMark(it.id, it.kind.toWire(), it.x, it.y, it.width, it.height, it.note) },
  strokes = strokes.map { stroke -> ComposerDraftStroke(stroke.id, stroke.points.map { ComposerDraftPoint(it.x, it.y) }) },
  redactions = redactions.map { it.toWire() },
)

/** Null (no edits on the wire) is the untouched image. */
fun ImageEdits.Companion.fromWire(wire: ComposerDraftImageEdits?): ImageEdits {
  wire ?: return ImageEdits()
  return ImageEdits(
    rotation = wire.rotation.toInt(),
    crop = wire.crop?.let(::rect),
    marks = wire.marks.map { ImageMark(kind(it.kind), it.x, it.y, it.width, it.height, it.note, it.id) },
    strokes = wire.strokes.map { stroke -> ImageStroke(stroke.points.map { EditPoint(it.x, it.y) }, stroke.id) },
    redactions = wire.redactions.map(::rect),
  )
}

/** What an image's edits send: nothing for an untouched image. */
fun ImageEdits.toWireOrNull(): ComposerDraftImageEdits? = if (isEmpty) null else toWire()

private fun EditRect.toWire() = ComposerDraftRect(x, y, width, height)

private fun rect(wire: ComposerDraftRect) = EditRect(wire.x, wire.y, wire.width, wire.height)

private fun ImageMarkKind.toWire() = when (this) {
  ImageMarkKind.Pin -> ComposerDraftMarkKind.pin
  ImageMarkKind.Box -> ComposerDraftMarkKind.box
  ImageMarkKind.Arrow -> ComposerDraftMarkKind.arrow
}

/** An unknown kind from a newer client draws as a pin rather than dropping the mark. */
private fun kind(wire: ComposerDraftMarkKind) = when (wire) {
  ComposerDraftMarkKind.box -> ImageMarkKind.Box
  ComposerDraftMarkKind.arrow -> ImageMarkKind.Arrow
  else -> ImageMarkKind.Pin
}
