package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.drafts.toWire
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChange
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChangeKind
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElementSource
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImage
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** spec/composites/shared-drafts.md, as the Android and Windows/Linux composer follows it. */
class ComposerDraftSharingTest {
  private val host = FakeComposerHost().apply {
    status("a1", RemoteAgentStatusStatus.idle)
    drafts = FakeDraftServer()
  }
  private val server get() = host.drafts!!
  private val preferences = Preferences(InMemoryKeyValueStore())
  private val drafts = DraftAttachments()
  private val marks = ImageEdits(marks = listOf(ImageMark(ImageMarkKind.Box, 0.1, 0.1, 0.2, 0.2, "this one", "m1")))

  private fun image(id: String, edits: ImageEdits = ImageEdits()) = ComposerDraftImage(id, "iVBORw0KGgo=", "image/png", edits.toWire())

  private fun TestScope.open(starter: ComposerStarter? = null): ComposerModel {
    val composer = ComposerModel(
      if (starter == null) "a1" else null, "s1", host, backgroundScope, starter, preferences, drafts,
      clock = { 1_000_000 + testScheduler.currentTime },
    )
    backgroundScope.launch { composer.load() }
    backgroundScope.launch { composer.syncDraft() }
    runCurrent()
    return composer
  }

  private fun TestScope.idle() {
    advanceTimeBy(5_000)
    runCurrent()
  }

  @Test fun `opening an agent shows the draft another client saved, marks included`() = runTest {
    val element = ComposerDraftElement("e1", ComposerDraftElementSource.browser, "button.primary", "<button>", note = "make it red")
    server.draft = server.draft.copy(text = "from the mac", textRev = 4, images = listOf(image("i1", marks)), pickedElements = listOf(element))
    val composer = open()
    assertEquals("from the mac", composer.text.value)
    assertEquals(listOf("i1"), composer.images.value.map { it.id })
    assertEquals(marks, composer.images.value.single().edits)
    assertEquals(listOf("button.primary" to "make it red"), composer.elements.value.map { it.title to it.note })
    assertEquals(listOf("get"), server.calls)
  }

  @Test fun `typing reaches the host once it pauses, and isn't pushed back when echoed`() = runTest {
    val composer = open()
    composer.setText("h")
    advanceTimeBy(100)
    composer.setText("hi")
    advanceTimeBy(299)
    runCurrent()
    assertFalse(server.calls.any { it.startsWith("set_text") })
    advanceTimeBy(2)
    runCurrent()
    assertEquals(listOf("get", "set_text:hi"), server.calls)
    assertFalse(drafts.loadSync("a1").textDirty)
    server.emit(ComposerDraftChange("a1", ComposerDraftChangeKind.text, composer.share.origin, 0.0, text = "hi", textRev = 1))
    idle()
    assertEquals(1, server.calls.count { it.startsWith("set_text") })
  }

  @Test fun `another client's image add and remove leave the text being typed alone`() = runTest {
    val composer = open()
    composer.setText("half typed", caret = 4)
    server.remoteAdd(image("i2"))
    runCurrent()
    assertEquals(listOf("i2"), composer.images.value.map { it.id })
    assertEquals("half typed" to 4, composer.text.value to composer.caret.value)
    server.remoteRemove("i2")
    runCurrent()
    assertTrue(composer.images.value.isEmpty())
    assertEquals("half typed" to 4, composer.text.value to composer.caret.value)
    assertFalse(server.calls.any { it.startsWith("add_images") || it.startsWith("remove_image") })
  }

  @Test fun `a remote text change waits while the user types, then lands without moving the caret`() = runTest {
    val composer = open()
    composer.setText("abc", caret = 1)
    advanceTimeBy(500)
    server.remoteText("the other device's words")
    runCurrent()
    assertEquals("abc", composer.text.value)
    advanceTimeBy(1_600)
    runCurrent()
    assertEquals("the other device's words", composer.text.value)
    assertEquals(1, composer.caret.value)
    idle()
    assertEquals(1, server.calls.count { it.startsWith("set_text") })
  }

  @Test fun `an idle composer takes a remote change at once and clamps the caret`() = runTest {
    val composer = open()
    composer.setText("a longer local text")
    idle()
    server.remoteText("short")
    runCurrent()
    assertEquals("short", composer.text.value)
    assertEquals(5, composer.caret.value)
  }

  @Test fun `local text that changed while a remote change was held wins and is pushed`() = runTest {
    val composer = open()
    composer.setText("local")
    advanceTimeBy(100)
    server.remoteText("remote")
    runCurrent()
    advanceTimeBy(500)
    composer.setText("local!")
    idle()
    assertEquals("local!", composer.text.value)
    assertEquals("local!", server.draft.text)
  }

  @Test fun `sending clears here and leaves the host's copy to the host`() = runTest {
    val composer = open()
    composer.setText("ship it")
    composer.attach(listOf(PendingImage(ImageAttachments.attachment(byteArrayOf(1), "image/png"))))
    runCurrent()
    composer.submit()
    idle()
    assertEquals(listOf("ship it"), host.sent.map { it.message })
    assertFalse(server.calls.any { it == "clear" || it == "set_text:" || it.startsWith("remove_image") })
    // The text never went up: the send cancelled its push.
    assertFalse(server.calls.any { it.startsWith("set_text") })
    assertEquals(dev.houwert.argus.core.drafts.DraftSyncCache(), drafts.loadSync("a1"))
  }

  @Test fun `a message sent from another device clears this composer`() = runTest {
    val composer = open()
    composer.setText("draft")
    composer.attach(listOf(PendingImage(ImageAttachments.attachment(byteArrayOf(1), "image/png"))))
    idle()
    server.accepted(origin = "other")
    runCurrent()
    assertEquals("", composer.text.value)
    assertTrue(composer.images.value.isEmpty())
    idle()
    assertEquals(1, server.calls.count { it.startsWith("set_text") })
  }

  @Test fun `edits made offline are pushed when the connection comes back`() = runTest {
    server.offline = true
    val composer = open()
    val photo = PendingImage(ImageAttachments.attachment(byteArrayOf(1), "image/png"))
    composer.setText("written offline")
    composer.attach(listOf(photo))
    idle()
    assertTrue(drafts.loadSync("a1").textDirty)

    server.offline = false
    server.draft = server.draft.copy(text = "older", textRev = 2, images = listOf(image("from-mac")))
    server.reconnects.emit(Unit)
    idle()
    assertEquals("written offline", server.draft.text)
    assertEquals(setOf("from-mac", photo.id), server.draft.images.map { it.id }.toSet())
    assertEquals(listOf("from-mac", photo.id), composer.images.value.map { it.id })
    assertFalse(drafts.loadSync("a1").textDirty)
  }

  @Test fun `an image removed here while offline is removed from the host on reconnect`() = runTest {
    server.draft = server.draft.copy(images = listOf(image("i1")))
    val composer = open()
    server.offline = true
    composer.removeImage("i1")
    idle()
    server.offline = false
    server.reconnects.emit(Unit)
    idle()
    assertTrue(server.draft.images.isEmpty())
    assertTrue(composer.images.value.isEmpty())
  }

  @Test fun `the start composer keeps its draft on the device`() = runTest {
    val composer = open(ComposerStarter("auto") { true })
    composer.setText("a new agent")
    composer.attach(listOf(PendingImage(ImageAttachments.attachment(byteArrayOf(1), "image/png"))))
    idle()
    assertTrue(server.calls.isEmpty())
  }

  @Test fun `a host without shared drafts leaves the composer local and quiet`() = runTest {
    host.drafts = null
    val composer = open()
    composer.setText("still works")
    idle()
    assertTrue(composer.share.unsupported)
    assertEquals("still works", composer.text.value)
    composer.submit()
    idle()
    assertEquals(listOf("still works"), host.sent.map { it.message })
  }
}
