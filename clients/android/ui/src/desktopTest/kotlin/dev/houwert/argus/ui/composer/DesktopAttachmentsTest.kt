package dev.houwert.argus.ui.composer

import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import javax.imageio.ImageIO
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Assume.assumeTrue
import kotlinx.coroutines.test.runTest

class DesktopAttachmentsTest {
  // The PNG signature and an IHDR chunk header: enough for the sniffer.
  private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52)

  @Test
  fun imagesGoToTheImagePathAndTheRestUpload() = runTest {
    val dir = Files.createTempDirectory("attach").toFile()
    val image = File(dir, "shot.PNG").apply { writeBytes(png) }
    val notes = File(dir, "notes.md").apply { writeText("# notes") }
    val split = DesktopAttachments.split(listOf(image, notes, dir))
    assertEquals(1, split.images.size)
    assertEquals(listOf("notes.md"), split.files.map { it.name })
    assertEquals("# notes", split.files.single().read()?.decodeToString())
    dir.deleteRecursively()
  }

  @Test
  fun mixedDropSplitsIntoImagesVideosAndFiles() = runTest {
    val dir = Files.createTempDirectory("attach").toFile()
    val image = File(dir, "shot.png").apply { writeBytes(png) }
    val video = File(dir, "broken.MOV").apply { writeText("not a video") }
    val pdf = File(dir, "spec.pdf").apply { writeText("%PDF") }
    val split = DesktopAttachments.split(listOf(image, video, pdf))
    assertEquals(1, split.images.size)
    assertEquals(listOf("broken.MOV", "spec.pdf"), split.files.map { it.name })
    // An unreadable video keeps its local path to open from, but no frame: a file chip with the video icon.
    assertNull(split.files[0].video)
    assertEquals(video.absolutePath, split.files[0].source)
    dir.deleteRecursively()
  }

  @Test
  fun aVideoGetsASquareFirstFrameAndItsLength() = runTest {
    // The ffmpeg command only makes the fixture; the app decodes with its bundled FFmpeg.
    val ffmpeg = listOf("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg").map(::File).firstOrNull { it.canExecute() }
    assumeTrue("ffmpeg isn't installed", ffmpeg != null)
    val dir = Files.createTempDirectory("attach").toFile()
    val video = File(dir, "clip.mp4")
    ProcessBuilder(ffmpeg!!.path, "-v", "error", "-f", "lavfi", "-i", "color=c=red:duration=3:size=640x360:rate=10", "-pix_fmt", "yuv420p", video.path)
      .redirectErrorStream(true).start().waitFor()
    val preview = DesktopAttachments.split(listOf(video)).files.single().video
    assertNotNull(preview)
    val frame = ImageIO.read(preview!!.thumbnail.inputStream())
    assertEquals(256, frame.width)
    assertEquals(256, frame.height)
    val centre = frame.getRGB(128, 128)
    assertTrue(centre shr 16 and 0xFF > 200 && centre shr 8 and 0xFF < 60 && centre and 0xFF < 60, "a red frame, got ${Integer.toHexString(centre)}")
    assertEquals(3.0, preview.durationSeconds!!, 0.1)
    dir.deleteRecursively()
  }

  @Test
  fun dropsArriveAsFileUris() {
    val file = File(System.getProperty("java.io.tmpdir"), "a b.txt")
    assertEquals(listOf(file), DesktopAttachments.filesFromUris(listOf(file.toURI().toString(), "::not a uri")))
  }
}
