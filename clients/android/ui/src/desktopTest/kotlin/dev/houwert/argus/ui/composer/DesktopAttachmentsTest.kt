package dev.houwert.argus.ui.composer

import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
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
  fun dropsArriveAsFileUris() {
    val file = File(System.getProperty("java.io.tmpdir"), "a b.txt")
    assertEquals(listOf(file), DesktopAttachments.filesFromUris(listOf(file.toURI().toString(), "::not a uri")))
  }
}
