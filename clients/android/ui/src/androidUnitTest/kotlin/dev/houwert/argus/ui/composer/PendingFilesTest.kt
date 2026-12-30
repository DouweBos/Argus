package dev.houwert.argus.ui.composer

import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingFilesTest {
  private val host = FakeComposerHost()

  private fun model(): ComposerModel {
    host.status("a1", RemoteAgentStatusStatus.idle)
    return ComposerModel("a1", "s1", host, CoroutineScope(Dispatchers.Unconfined), preferences = Preferences(InMemoryKeyValueStore()))
  }

  @Test fun videoNamesAreDetected() {
    assertTrue(PendingFile.isVideoName("demo.mp4"))
    assertTrue(PendingFile.isVideoName("Screen Recording.MOV"))
    assertTrue(PendingFile.isVideoName("clip.m4v"))
    assertFalse(PendingFile.isVideoName("spec.pdf"))
    assertFalse(PendingFile.isVideoName("mp4"))
    assertFalse(PendingFile.isVideoName("movie.webm"))
  }

  @Test fun durationsFormatLikeAPlayer() {
    assertEquals("0:00", PendingFile.formatDuration(0.0))
    assertEquals("0:07", PendingFile.formatDuration(7.2))
    assertEquals("1:23", PendingFile.formatDuration(83.0))
    assertEquals("10:00", PendingFile.formatDuration(599.6))
    assertEquals("1:02:03", PendingFile.formatDuration(3723.0))
  }

  @Test fun aVideoWithAFrameShowsAsAVideoAndOneWithoutAsAFile() {
    val preview = VideoPreview(byteArrayOf(1), 7.0)
    assertTrue(PendingFile("demo.mp4", 1, video = preview).showsVideo)
    assertFalse(PendingFile("broken.mov", 1).showsVideo)
    assertFalse(PendingFile("spec.pdf", 1).showsVideo)
  }

  @Test fun mixedAttachKeepsEachKindAndCountsTheVideo() {
    val composer = model()
    val affordances = mutableListOf<ChatInputAffordance>()
    composer.onAffordance = { affordances += it }
    val preview = VideoPreview(byteArrayOf(1, 2), 83.0)
    composer.attachFiles(
      listOf(
        PickedFile("demo.mp4", 3, preview, "/local/demo.mp4") { ByteArray(3) },
        PickedFile("broken.mov", 3) { ByteArray(3) },
        PickedFile("spec.pdf", 3) { ByteArray(3) },
      ),
    )
    val files = composer.files.value
    assertEquals(listOf("demo.mp4", "broken.mov", "spec.pdf"), files.map { it.name })
    assertSame(preview, files[0].video)
    assertEquals("/local/demo.mp4", files[0].source)
    assertNull(files[1].video)
    assertNull(files[2].video)
    assertEquals(listOf(ChatInputAffordance.FileAttach, ChatInputAffordance.VideoAttach), affordances)
  }

  @Test fun noVideoNoVideoAttach() {
    val composer = model()
    val affordances = mutableListOf<ChatInputAffordance>()
    composer.onAffordance = { affordances += it }
    composer.attachFiles(listOf(PickedFile("spec.pdf", 3) { ByteArray(3) }))
    assertEquals(listOf(ChatInputAffordance.FileAttach), affordances)
  }

  @Test fun aVideoSendsAsAPathOnTheAttachedFilesLine() {
    val composer = model()
    composer.setText("why does it flicker")
    composer.attachFiles(
      listOf(
        PickedFile("demo.mp4", 3, VideoPreview(byteArrayOf(1), 7.0), "/local/demo.mp4") { ByteArray(3) },
        PickedFile("spec.pdf", 3) { ByteArray(3) },
      ),
    )
    assertNotNull(composer.files.value.first().path)
    composer.submit()
    val sent = host.sent.single()
    assertEquals("why does it flicker\n\nAttached files: @.argus/attachments/x/demo.mp4 @.argus/attachments/x/spec.pdf", sent.message)
    assertTrue(sent.images.isEmpty())
  }
}
