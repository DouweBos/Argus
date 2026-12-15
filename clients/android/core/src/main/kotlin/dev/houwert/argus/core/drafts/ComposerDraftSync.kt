package dev.houwert.argus.core.drafts

/**
 * The rules a composer follows to share its draft through the host (spec/composites/shared-drafts.md).
 * Pure, a port of `packages/client-core/src/composerDraftSync.ts` keeping its names and cases.
 */
object ComposerDraftSync {
  /** A remote text change waits this long after the last local keystroke. */
  const val DRAFT_HOLD_MS = 2000L
  /** Local typing reaches the host this long after the last keystroke. */
  const val DRAFT_PUSH_DEBOUNCE_MS = 300L

  fun noteLocalTyping(s: DraftTextSync, now: Long): DraftTextSync = s.copy(lastTypedAt = now)

  /** The local user typed within the hold window. */
  fun isTyping(s: DraftTextSync, now: Long): Boolean = s.lastTypedAt > 0 && now - s.lastTypedAt < DRAFT_HOLD_MS

  /** A `text` change from another client arrived. */
  fun receiveRemoteText(s: DraftTextSync, text: String, rev: Long, localText: String, now: Long): Pair<DraftTextSync, RemoteTextDecision> {
    if (rev <= s.rev) return s to RemoteTextDecision.Ignore
    if (text == localText) return s.copy(rev = rev, held = null) to RemoteTextDecision.Ignore
    if (isTyping(s, now)) {
      // A second change while held replaces the first, keeping the text the hold began with.
      val localAtHold = s.held?.localAtHold ?: localText
      return s.copy(held = DraftTextSync.Held(text, rev, localAtHold)) to RemoteTextDecision.Hold(s.lastTypedAt + DRAFT_HOLD_MS)
    }
    return s.copy(rev = rev, held = null) to RemoteTextDecision.Apply(text)
  }

  /** The hold timer fired. */
  fun resolveHeldText(s: DraftTextSync, localText: String, now: Long): Pair<DraftTextSync, HeldTextDecision> {
    val held = s.held ?: return s to HeldTextDecision.None
    if (isTyping(s, now)) return s to HeldTextDecision.Wait(s.lastTypedAt + DRAFT_HOLD_MS)
    val state = s.copy(rev = maxOf(s.rev, held.rev), held = null)
    return if (localText != held.localAtHold) state to HeldTextDecision.Push(localText)
    else state to HeldTextDecision.Apply(held.text)
  }

  /** The host answered a text write with its revision; a held change it overtook is dropped. */
  fun notePushed(s: DraftTextSync, rev: Long): DraftTextSync =
    s.copy(rev = maxOf(s.rev, rev), held = s.held?.takeIf { it.rev > rev })

  /**
   * Opening the composer, or reconnecting: the host's draft against the copy this device kept.
   * Text: local edits not yet pushed win (last writer), else the host's. Images merge by id: the
   * host's set, plus what was attached here and never reached it, minus what was removed here; an
   * id this device saw on the host that is gone there was removed elsewhere, so it goes here too.
   */
  fun <I, E> mergeDraftOnLoad(host: DraftContent<I, E>, local: LocalDraft<I, E>, id: (I) -> String): DraftMerge<I, E> {
    val synced = local.syncedImageIds.toSet()
    val localIds = local.images.map(id).toSet()
    val hostIds = host.images.map(id).toSet()
    val removeImageIds = host.images.map(id).filter { it in synced && it !in localIds }
    val removed = removeImageIds.toSet()
    val addImages = local.images.filter { id(it) !in hostIds && id(it) !in synced }
    val images = host.images
      .filter { id(it) !in removed }
      .map { image -> if (id(image) in local.dirtyEditIds) local.images.firstOrNull { id(it) == id(image) } ?: image else image } +
      addImages
    val editImageIds = local.dirtyEditIds.filter { it in hostIds && it !in removed }
    return DraftMerge(
      text = if (local.textDirty) local.text else host.text,
      images = images,
      elements = if (local.elementsDirty) local.elements else host.elements,
      push = DraftMerge.Push(
        text = if (local.textDirty && local.text != host.text) local.text else null,
        addImages = addImages,
        removeImageIds = removeImageIds,
        editImageIds = editImageIds,
        elements = if (local.elementsDirty) local.elements else null,
      ),
    )
  }
}

data class DraftTextSync(
  /** The host's text revision this client last applied or wrote. */
  val rev: Long = 0,
  /** Epoch ms of the last local keystroke; 0 for none. */
  val lastTypedAt: Long = 0,
  /** A remote text held while the user types, and the local text when it came. */
  val held: Held? = null,
) {
  data class Held(val text: String, val rev: Long, val localAtHold: String)
}

sealed interface RemoteTextDecision {
  /** Show `text` in place, keeping focus and caret. */
  data class Apply(val text: String) : RemoteTextDecision
  /** Wait until the user is idle, then call `resolveHeldText`. */
  data class Hold(val at: Long) : RemoteTextDecision
  /** Older than what this client has, or already shown: nothing to do. */
  data object Ignore : RemoteTextDecision
}

sealed interface HeldTextDecision {
  data class Apply(val text: String) : HeldTextDecision
  data object None : HeldTextDecision
  /** The local text changed since the hold: it wins and goes to the host. */
  data class Push(val text: String) : HeldTextDecision
  /** Still typing: check again at `at`. */
  data class Wait(val at: Long) : HeldTextDecision
}

data class DraftContent<I, E>(val text: String, val images: List<I>, val elements: List<E>)

data class LocalDraft<I, E>(
  val text: String = "",
  /** Typed here since the last push the host answered. */
  val textDirty: Boolean = false,
  val images: List<I> = emptyList(),
  /** Ids this device last saw on the host. */
  val syncedImageIds: List<String> = emptyList(),
  /** Ids whose edits changed here since the last push. */
  val dirtyEditIds: List<String> = emptyList(),
  val elements: List<E> = emptyList(),
  val elementsDirty: Boolean = false,
)

data class DraftMerge<I, E>(val text: String, val images: List<I>, val elements: List<E>, val push: Push<I, E>) {
  data class Push<I, E>(
    val text: String?,
    val addImages: List<I>,
    val removeImageIds: List<String>,
    val editImageIds: List<String>,
    val elements: List<E>?,
  )
}
