package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.drafts.fromWire
import dev.houwert.argus.core.drafts.toWireOrNull
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElementCrop
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElementSource
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImage
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment

// The composer's attachments as the shared draft carries them, and back; a round trip is lossless.

fun PendingImage.toDraftImage() = ComposerDraftImage(id, attachment.data, attachment.mediaType, edits.toWireOrNull())

fun ComposerDraftImage.toPending() = PendingImage(RemoteImageAttachment(data, mediaType), id, ImageEdits.fromWire(edits))

fun PickedElement.toDraftElement() = ComposerDraftElement(
  id = id,
  source = if (source == PickedElement.Source.Device) ComposerDraftElementSource.device else ComposerDraftElementSource.browser,
  title = title,
  context = context,
  crop = crop?.let { ComposerDraftElementCrop(it.data, it.mediaType) },
  note = note,
)

fun ComposerDraftElement.toPicked() = PickedElement(
  source = if (source == ComposerDraftElementSource.device) PickedElement.Source.Device else PickedElement.Source.Browser,
  title = title,
  context = context,
  crop = crop?.let { RemoteImageAttachment(it.data, it.mediaType) },
  id = id,
  note = note,
)
