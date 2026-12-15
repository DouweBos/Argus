package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.drafts.ComposerDraftSync
import dev.houwert.argus.core.drafts.DraftContent
import dev.houwert.argus.core.drafts.DraftSyncCache
import dev.houwert.argus.core.drafts.DraftTextSync
import dev.houwert.argus.core.drafts.HeldTextDecision
import dev.houwert.argus.core.drafts.LocalDraft
import dev.houwert.argus.core.drafts.RemoteTextDecision
import dev.houwert.argus.core.drafts.fromWire
import dev.houwert.argus.core.drafts.toWireOrNull
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.ComposerDraft
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChange
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChangeKind
import dev.houwert.argus.kit.storage.PreferenceKey
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// An agent's composer shares its text, images and picked elements through the host
// (spec/composites/shared-drafts.md). The start composer has no agent and stays local.

/** One composer's side of its agent's shared draft. */
internal class DraftShare {
  /** Tells this composer's own changes from another's when the host echoes them. */
  val origin: String = UUID.randomUUID().toString()
  var text = DraftTextSync()
  /** The host has no shared drafts: local only, as before them. */
  var unsupported = false
  /** The local copy was read in; it's read once, before the first merge. */
  var restored = false
  var pushJob: Job? = null
  var holdJob: Job? = null
  var cache = DraftSyncCache()
}

private val ComposerModel.shares: Boolean get() = starter == null && !share.unsupported

/** Restores this device's copy of the draft, ids and elements included. */
internal fun ComposerModel.restoreDraft() {
  if (share.restored) return
  share.restored = true
  val draft = preferences.string(PreferenceKey.draft(agentId)).orEmpty()
  replaceText(draft, draft.length, typed = false)
  val cache = draftImages.loadSync(agentId)
  val edits = draftImages.loadEdits(agentId)
  _images.value = draftImages.load(agentId).mapIndexed { index, image ->
    PendingImage(image, cache.imageIds.getOrNull(index) ?: UUID.randomUUID().toString(), edits.getOrNull(index) ?: ImageEdits())
  }
  share.cache = cache
  if (starter == null) _elements.value = cache.elements.map { it.toPicked() }
}

/** While the composer shows: merge with the host's draft now and after each reconnect, and follow its changes. */
suspend fun ComposerModel.syncDraft() {
  if (starter != null) return
  restoreDraft()
  try {
    coroutineScope {
      launch { host.composerDraftChanges.collect { receiveDraftChange(it) } }
      launch { host.reconnects.collect { mergeWithHost() } }
      mergeWithHost()
    }
  } finally {
    share.holdJob?.cancel()
  }
}

/** The host's draft against this device's copy; what was changed here goes up. */
internal suspend fun ComposerModel.mergeWithHost() {
  if (starter != null) return
  share.unsupported = false
  val draft = draftCall { host.draftGet(agentId) } ?: return
  val cache = share.cache
  val merged = ComposerDraftSync.mergeDraftOnLoad(
    DraftContent(draft.text, draft.images.map { it.toPending() }, draft.pickedElements.map { it.toPicked() }),
    LocalDraft(_text.value, cache.textDirty, _images.value, cache.syncedImageIds, cache.dirtyEditIds, _elements.value, cache.elementsDirty),
  ) { it.id }
  share.text = ComposerDraftSync.notePushed(share.text, draft.textRev)
  if (merged.text != _text.value) applyRemoteText(merged.text)
  _images.value = merged.images
  _elements.value = merged.elements
  saveImages()
  noteSynced(draft)
  // Typed here but already the host's text: nothing left to push.
  if (merged.push.text == null) updateShareCache { it.copy(textDirty = false) }
  merged.push.text?.let { pushText(it) }
  if (merged.push.addImages.isNotEmpty()) pushImages(merged.push.addImages)
  merged.push.removeImageIds.forEach { id -> draftCall { host.draftRemoveImage(agentId, id, share.origin) }?.let { noteSynced(it) } }
  merged.push.editImageIds.forEach { sendImageEdits(it) }
  merged.push.elements?.let { sendElements() }
}

/** Another client's change; this composer's own echo is skipped, and nothing applied is pushed back. */
internal fun ComposerModel.receiveDraftChange(change: ComposerDraftChange) {
  if (starter != null || change.agentId != agentId || change.origin == share.origin) return
  when (change.kind) {
    ComposerDraftChangeKind.text -> {
      val text = change.text ?: return
      val (state, decision) = ComposerDraftSync.receiveRemoteText(share.text, text, change.textRev ?: return, _text.value, clock())
      share.text = state
      when (decision) {
        is RemoteTextDecision.Apply -> applyRemoteText(decision.text)
        is RemoteTextDecision.Hold -> scheduleHold(decision.at)
        RemoteTextDecision.Ignore -> Unit
      }
    }
    ComposerDraftChangeKind.imagesAdded -> {
      val incoming = change.images.orEmpty()
      val here = _images.value.map { it.id }.toSet()
      _images.value = _images.value + incoming.filter { it.id !in here }.map { it.toPending() }
      saveImages()
      updateShareCache { it.copy(syncedImageIds = (it.syncedImageIds + incoming.map { image -> image.id }).distinct()) }
    }
    ComposerDraftChangeKind.imageRemoved -> {
      val id = change.imageId ?: return
      _images.value = _images.value.filterNot { it.id == id }
      saveImages()
      updateShareCache { it.copy(syncedImageIds = it.syncedImageIds - id, dirtyEditIds = it.dirtyEditIds - id) }
    }
    ComposerDraftChangeKind.imageEdits -> {
      val id = change.imageId ?: return
      _images.value = _images.value.map { if (it.id == id) it.copy(edits = ImageEdits.fromWire(change.edits)) else it }
      saveImages()
      updateShareCache { it.copy(dirtyEditIds = it.dirtyEditIds - id) }
    }
    ComposerDraftChangeKind.elements -> {
      _elements.value = change.pickedElements.orEmpty().map { it.toPicked() }
      updateShareCache { it.copy(elementsDirty = false) }
    }
    ComposerDraftChangeKind.cleared -> {
      cancelTextSync()
      share.text = DraftTextSync(rev = maxOf(share.text.rev, change.textRev ?: 0))
      applyRemoteText("")
      _images.value = emptyList()
      _elements.value = emptyList()
      draftImages.remove(agentId)
      updateShareCache { DraftSyncCache() }
    }
  }
}

/** In place: the caret stays where it was (clamped), focus and keyboard untouched. */
private fun ComposerModel.applyRemoteText(text: String) {
  share.pushJob?.cancel()
  _caret.value = _caret.value.coerceAtMost(text.length)
  _text.value = text
  if (text.isEmpty()) preferences.remove(PreferenceKey.draft(agentId)) else preferences.set(text, PreferenceKey.draft(agentId))
  updateShareCache { it.copy(textDirty = false) }
}

private fun ComposerModel.scheduleHold(at: Long) {
  share.holdJob?.cancel()
  share.holdJob = scope.launch {
    delay((at - clock()).coerceAtLeast(0))
    val (state, decision) = ComposerDraftSync.resolveHeldText(share.text, _text.value, clock())
    share.text = state
    when (decision) {
      is HeldTextDecision.Apply -> applyRemoteText(decision.text)
      is HeldTextDecision.Push -> {
        share.pushJob?.cancel()
        pushText(decision.text)
      }
      is HeldTextDecision.Wait -> scheduleHold(decision.at)
      HeldTextDecision.None -> Unit
    }
  }
}

private fun ComposerModel.cancelTextSync() {
  share.pushJob?.cancel()
  share.holdJob?.cancel()
  share.text = share.text.copy(held = null, lastTypedAt = 0)
}

/** A local edit to the text: it goes up once the typing pauses. */
internal fun ComposerModel.noteDraftTyped() {
  if (starter != null) return
  share.text = ComposerDraftSync.noteLocalTyping(share.text, clock())
  if (!share.cache.textDirty) updateShareCache { it.copy(textDirty = true) }
  if (share.unsupported) return
  share.pushJob?.cancel()
  share.pushJob = scope.launch {
    delay(ComposerDraftSync.DRAFT_PUSH_DEBOUNCE_MS)
    pushText(_text.value)
  }
}

private suspend fun ComposerModel.pushText(text: String) {
  val draft = draftCall { host.draftSetText(agentId, text, share.origin) } ?: return
  share.text = ComposerDraftSync.notePushed(share.text, draft.textRev)
  if (_text.value == text) updateShareCache { it.copy(textDirty = false) }
  noteSynced(draft)
}

/**
 * The composer was emptied. A send leaves the host's copy to the host, which clears it on accepting
 * the message and tells the other clients; anything else clears it by hand.
 */
internal fun ComposerModel.draftCleared(sent: Boolean) {
  if (starter != null) return
  cancelTextSync()
  if (sent) return updateShareCache { DraftSyncCache() }
  updateShareCache { it.copy(textDirty = true, dirtyEditIds = emptyList(), elementsDirty = true) }
  if (share.unsupported) return
  scope.launch {
    draftCall { host.draftClear(agentId, share.origin) } ?: return@launch
    if (_text.value.isEmpty() && _images.value.isEmpty() && _elements.value.isEmpty()) updateShareCache { DraftSyncCache() }
  }
}

internal fun ComposerModel.pushAddedImages(images: List<PendingImage>) {
  if (shares) scope.launch { pushImages(images) }
}

private suspend fun ComposerModel.pushImages(images: List<PendingImage>) {
  draftCall { host.draftAddImages(agentId, images.map { it.toDraftImage() }, share.origin) }?.let { noteSynced(it) }
}

internal fun ComposerModel.pushRemovedImage(id: String) {
  if (starter == null) updateShareCache { it.copy(dirtyEditIds = it.dirtyEditIds - id) }
  if (shares) scope.launch { draftCall { host.draftRemoveImage(agentId, id, share.origin) }?.let { noteSynced(it) } }
}

internal fun ComposerModel.pushImageEdits(id: String) {
  if (starter == null) updateShareCache { it.copy(dirtyEditIds = (it.dirtyEditIds + id).distinct()) }
  if (shares) scope.launch { sendImageEdits(id) }
}

private suspend fun ComposerModel.sendImageEdits(id: String) {
  val edits = _images.value.firstOrNull { it.id == id }?.edits ?: return
  val draft = draftCall { host.draftSetImageEdits(agentId, id, edits.toWireOrNull(), share.origin) } ?: return
  if (_images.value.firstOrNull { it.id == id }?.edits == edits) updateShareCache { it.copy(dirtyEditIds = it.dirtyEditIds - id) }
  noteSynced(draft)
}

internal fun ComposerModel.pushElements() {
  if (starter != null) return
  updateShareCache { it.copy(elementsDirty = true) }
  if (shares) scope.launch { sendElements() }
}

private suspend fun ComposerModel.sendElements() {
  val elements = _elements.value
  val draft = draftCall { host.draftSetElements(agentId, elements.map { it.toDraftElement() }, share.origin) } ?: return
  if (_elements.value == elements) updateShareCache { it.copy(elementsDirty = false) }
  noteSynced(draft)
}

/** The host's answer says which images it holds. */
private fun ComposerModel.noteSynced(draft: ComposerDraft) =
  updateShareCache { it.copy(syncedImageIds = draft.images.map { image -> image.id }) }

/** The local cache follows the composer: its image ids and elements, and what [change] says. */
internal fun ComposerModel.updateShareCache(change: (DraftSyncCache) -> DraftSyncCache) {
  if (starter != null) return
  val next = change(share.cache).copy(imageIds = _images.value.map { it.id }, elements = _elements.value.map { it.toDraftElement() })
  if (next == share.cache) return
  share.cache = next
  draftImages.saveSync(next, agentId)
}

/**
 * Null when the call failed: what it carried stays marked as changed here for the next merge. A host
 * without shared drafts turns sharing off, quietly; nothing is ever reported.
 */
private suspend fun <T> ComposerModel.draftCall(call: suspend () -> T): T? = try {
  call()
} catch (cancelled: CancellationException) {
  throw cancelled
} catch (error: Exception) {
  if (host.isUnsupported(error)) share.unsupported = true
  null
}
