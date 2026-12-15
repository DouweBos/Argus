package dev.houwert.argus.core.drafts

import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import kotlinx.serialization.Serializable

/**
 * What a shared draft's merge needs besides the text and images this device keeps: whether each
 * part changed here since the host last confirmed it, the ids the host held, and the elements.
 */
@Serializable
data class DraftSyncCache(
  /** Each image's id, in the attachments' order. */
  val imageIds: List<String> = emptyList(),
  val textDirty: Boolean = false,
  val syncedImageIds: List<String> = emptyList(),
  val dirtyEditIds: List<String> = emptyList(),
  val elements: List<ComposerDraftElement> = emptyList(),
  val elementsDirty: Boolean = false,
)
