package dev.houwert.argus.ui.composer

import dev.houwert.argus.kit.protocol.generated.ComposerDraft
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChange
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChangeKind
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImage
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImageEdits
import java.io.IOException
import kotlinx.coroutines.flow.MutableSharedFlow

/** The host's side of one agent's shared draft, as `packages/host/src/services/drafts/` keeps it. */
class FakeDraftServer(private val agentId: String = "a1") {
  var draft = ComposerDraft(agentId, "", 0, 0.0, emptyList(), emptyList())
  /** Unreachable: every call fails as a dropped connection does. */
  var offline = false
  val calls = mutableListOf<String>()
  val changes = MutableSharedFlow<ComposerDraftChange>(extraBufferCapacity = 64)
  val reconnects = MutableSharedFlow<Unit>(extraBufferCapacity = 8)

  private fun call(name: String): ComposerDraft {
    if (offline) throw IOException("offline")
    calls += name
    return draft
  }

  fun get() = call("get")

  fun setText(text: String): ComposerDraft {
    call("set_text:$text")
    draft = draft.copy(text = text, textRev = draft.textRev + 1)
    return draft
  }

  fun addImages(images: List<ComposerDraftImage>): ComposerDraft {
    call("add_images:${images.joinToString(",") { it.id }}")
    val held = draft.images.map { it.id }.toSet()
    draft = draft.copy(images = draft.images + images.filter { it.id !in held })
    return draft
  }

  fun removeImage(id: String): ComposerDraft {
    call("remove_image:$id")
    draft = draft.copy(images = draft.images.filterNot { it.id == id })
    return draft
  }

  fun setEdits(id: String, edits: ComposerDraftImageEdits?): ComposerDraft {
    call("set_image_edits:$id")
    draft = draft.copy(images = draft.images.map { if (it.id == id) it.copy(edits = edits) else it })
    return draft
  }

  fun setElements(elements: List<ComposerDraftElement>): ComposerDraft {
    call("set_elements:${elements.size}")
    draft = draft.copy(pickedElements = elements)
    return draft
  }

  fun clear() {
    call("clear")
    draft = draft.copy(text = "", textRev = draft.textRev + 1, images = emptyList(), pickedElements = emptyList())
  }

  /** Another device's write, as its event reaches this one. */
  fun remoteText(text: String) {
    draft = draft.copy(text = text, textRev = draft.textRev + 1)
    emit(ComposerDraftChange(agentId, ComposerDraftChangeKind.text, "other", 0.0, text = text, textRev = draft.textRev))
  }

  fun remoteAdd(vararg images: ComposerDraftImage) {
    draft = draft.copy(images = draft.images + images)
    emit(ComposerDraftChange(agentId, ComposerDraftChangeKind.imagesAdded, "other", 0.0, images = images.toList()))
  }

  fun remoteRemove(id: String) {
    draft = draft.copy(images = draft.images.filterNot { it.id == id })
    emit(ComposerDraftChange(agentId, ComposerDraftChangeKind.imageRemoved, "other", 0.0, imageId = id))
  }

  /** The host accepted a send (from any device) and cleared the draft. */
  fun accepted(origin: String? = null) {
    draft = draft.copy(text = "", textRev = draft.textRev + 1, images = emptyList(), pickedElements = emptyList())
    emit(ComposerDraftChange(agentId, ComposerDraftChangeKind.cleared, origin, 0.0, textRev = draft.textRev))
  }

  fun emit(change: ComposerDraftChange) = check(changes.tryEmit(change))
}
