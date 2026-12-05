package dev.houwert.argus.core.git

import dev.houwert.argus.core.git.ConflictFile.Choice
import dev.houwert.argus.core.git.ConflictFile.Part
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ConflictFileTest {
  private val text = """
    top
    <<<<<<< HEAD
    ours 1
    ours 2
    ||||||| base
    original
    =======
    theirs
    >>>>>>> feature
    middle
    <<<<<<< HEAD
    a
    =======
    b
    >>>>>>> feature
    bottom
  """.trimIndent() + "\n"

  @Test
  fun splitsAtMarkers() {
    val file = ConflictFile.parse(text)
    assertEquals(2, file.conflicts.size)
    val first = file.conflicts[0]
    assertEquals(listOf("ours 1", "ours 2"), first.ours)
    assertEquals(listOf("original"), first.base)
    assertEquals(listOf("theirs"), first.theirs)
    assertEquals("HEAD", first.oursLabel)
    assertEquals("feature", first.theirsLabel)
    assertNull(file.conflicts[1].base)
    assertEquals(Part.Clean(listOf("top")), file.parts.first())
  }

  @Test
  fun resolvesOnceEveryConflictIsAnswered() {
    val file = ConflictFile.parse(text)
    assertNull(file.resolve(mapOf(0 to Choice.Ours)))
    assertEquals(
      "top\nours 1\nours 2\nmiddle\nb\na\nbottom\n",
      file.resolve(mapOf(0 to Choice.Ours, 1 to Choice.TheirsThenOurs)),
    )
  }

  @Test
  fun anUnterminatedBlockIsText() {
    val file = ConflictFile.parse("x\n<<<<<<< HEAD\ny\n")
    assertEquals(0, file.conflicts.size)
    assertEquals("x\n<<<<<<< HEAD\ny\n", file.resolve(emptyMap()))
  }
}
