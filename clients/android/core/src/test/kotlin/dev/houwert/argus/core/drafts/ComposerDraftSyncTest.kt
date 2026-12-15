package dev.houwert.argus.core.drafts

import dev.houwert.argus.core.drafts.ComposerDraftSync.DRAFT_HOLD_MS
import dev.houwert.argus.core.drafts.ComposerDraftSync.mergeDraftOnLoad
import dev.houwert.argus.core.drafts.ComposerDraftSync.notePushed
import dev.houwert.argus.core.drafts.ComposerDraftSync.noteLocalTyping
import dev.houwert.argus.core.drafts.ComposerDraftSync.receiveRemoteText
import dev.houwert.argus.core.drafts.ComposerDraftSync.resolveHeldText
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import org.junit.Test

/** The same cases as `packages/client-core/src/composerDraftSync.test.ts`. */
class ComposerDraftSyncTest {
  // Shared draft text

  @Test fun `applies a remote change when the user is idle`() {
    val s = noteLocalTyping(DraftTextSync(rev = 1), 1000)
    val (state, decision) = receiveRemoteText(s, "remote", 2, "local", 1000 + DRAFT_HOLD_MS)
    assertEquals(RemoteTextDecision.Apply("remote"), decision)
    assertEquals(2, state.rev)
  }

  @Test fun `ignores an older revision and a change it already shows`() {
    val s = DraftTextSync(rev = 3)
    assertEquals(RemoteTextDecision.Ignore, receiveRemoteText(s, "x", 3, "y", 0).second)
    val same = receiveRemoteText(s, "y", 4, "y", 0)
    assertEquals(RemoteTextDecision.Ignore, same.second)
    assertEquals(4, same.first.rev)
  }

  @Test fun `holds a remote change while the user types, then applies it if nothing changed here`() {
    val typing = noteLocalTyping(DraftTextSync(rev = 1), 1000)
    val held = receiveRemoteText(typing, "remote", 2, "local", 1500)
    assertEquals(RemoteTextDecision.Hold(1000 + DRAFT_HOLD_MS), held.second)
    val early = resolveHeldText(held.first, "local", 2000)
    assertEquals(HeldTextDecision.Wait(1000 + DRAFT_HOLD_MS), early.second)
    val idle = resolveHeldText(held.first, "local", 1000 + DRAFT_HOLD_MS)
    assertEquals(HeldTextDecision.Apply("remote"), idle.second)
    assertEquals(2, idle.first.rev)
    assertNull(idle.first.held)
  }

  @Test fun `lets the local text win when it changed while held`() {
    val typing = noteLocalTyping(DraftTextSync(rev = 1), 1000)
    val held = receiveRemoteText(typing, "remote", 2, "local", 1500).first
    val more = noteLocalTyping(held, 1800)
    assertEquals(HeldTextDecision.Push("local!"), resolveHeldText(more, "local!", 1800 + DRAFT_HOLD_MS).second)
  }

  @Test fun `keeps the text a hold began with across a second remote change`() {
    val typing = noteLocalTyping(DraftTextSync(rev = 1), 1000)
    val first = receiveRemoteText(typing, "a", 2, "l", 1100)
    val second = receiveRemoteText(first.first, "b", 3, "l", 1200)
    assertEquals(DraftTextSync.Held("b", 3, "l"), second.first.held)
    assertEquals(HeldTextDecision.Apply("b"), resolveHeldText(second.first, "l", 5000).second)
  }

  @Test fun `drops a held change that this client's own later write overtook`() {
    val typing = noteLocalTyping(DraftTextSync(rev = 1), 1000)
    val held = receiveRemoteText(typing, "remote", 2, "l", 1100)
    val pushed = notePushed(held.first, 3)
    assertNull(pushed.held)
    assertEquals(HeldTextDecision.None, resolveHeldText(pushed, "l!", 5000).second)
    assertNotNull(notePushed(held.first, 1).held)
  }

  @Test fun `never moves the revision backwards on a push answer`() {
    assertEquals(5, notePushed(DraftTextSync(rev = 5), 4).rev)
    assertEquals(7, notePushed(DraftTextSync(rev = 5), 7).rev)
  }

  // Shared draft load

  private data class Img(val id: String, val edits: String = "")

  private fun merge(host: DraftContent<Img, String>, local: LocalDraft<Img, String>) = mergeDraftOnLoad(host, local) { it.id }

  @Test fun `takes the host's draft when nothing was changed here`() {
    val merged = merge(
      DraftContent("host", listOf(Img("a")), listOf("e")),
      LocalDraft(text = "stale", images = listOf(Img("b")), syncedImageIds = listOf("b")),
    )
    assertEquals("host", merged.text)
    assertEquals(listOf(Img("a")), merged.images)
    assertEquals(listOf("e"), merged.elements)
    assertEquals(DraftMerge.Push<Img, String>(null, emptyList(), emptyList(), emptyList(), null), merged.push)
  }

  @Test fun `pushes what an offline device wrote - its text, new images, removals and edits`() {
    val merged = merge(
      DraftContent("host", listOf(Img("kept"), Img("gone-here"), Img("edited"), Img("new-there")), emptyList()),
      LocalDraft(
        text = "offline words",
        textDirty = true,
        images = listOf(Img("kept"), Img("edited", "marks"), Img("new-here")),
        syncedImageIds = listOf("kept", "gone-here", "edited"),
        dirtyEditIds = listOf("edited"),
      ),
    )
    assertEquals("offline words", merged.text)
    assertEquals(listOf(Img("kept"), Img("edited", "marks"), Img("new-there"), Img("new-here")), merged.images)
    assertEquals("offline words", merged.push.text)
    assertEquals(listOf(Img("new-here")), merged.push.addImages)
    assertEquals(listOf("gone-here"), merged.push.removeImageIds)
    assertEquals(listOf("edited"), merged.push.editImageIds)
  }

  @Test fun `drops an image removed on another device`() {
    val merged = merge(DraftContent("", emptyList(), emptyList()), LocalDraft(images = listOf(Img("a")), syncedImageIds = listOf("a")))
    assertEquals(emptyList(), merged.images)
    assertEquals(emptyList(), merged.push.addImages)
  }
}
