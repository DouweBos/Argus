package dev.houwert.argus.core.code

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class FilePasteTest {
  @Test
  fun namesNeverOverwrite() {
    assertEquals(listOf("a.png", "src"), FilePaste.names(listOf("a.png" to false, "src" to true), setOf("b")))
    assertEquals(listOf("a copy.png", "src copy"), FilePaste.names(listOf("a.png" to false, "src" to true), setOf("a.png", "src")))
    assertEquals(listOf("a.png", "a copy.png"), FilePaste.names(listOf("a.png" to false, "a.png" to false), emptySet()))
  }

  @Test
  fun refusesGit() {
    assertNotNull(FilePaste.refusal(".git", listOf("x")))
    assertNotNull(FilePaste.refusal(".git/hooks", listOf("x")))
    assertNotNull(FilePaste.refusal("", listOf(".git")))
    assertNull(FilePaste.refusal("src/.github", listOf("x")))
  }

  @Test
  fun knowsWhatIsInside() {
    assertTrue(FilePaste.isInside("/w/src/lib", "/w/src"))
    assertTrue(FilePaste.isInside("/w/src", "/w/src"))
    assertFalse(FilePaste.isInside("/w/src2", "/w/src"))
    assertTrue(FilePaste.isInside("C:\\w\\src\\lib", "C:\\w\\src", '\\'))
  }

  @Test
  fun readsUriLists() {
    val text = "# copied\r\nfile:///home/me/My%20Logo.png\r\nhttps://example.com/x\r\nfile:///home/me/src\r\n"
    assertEquals(listOf("/home/me/My Logo.png", "/home/me/src"), FilePaste.parseUriList(text))
  }
}
