package dev.houwert.argus.core.images

import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json
import org.junit.Test

class ImageEditsTest {
  @Test
  fun notesNumberEachMarkByKind() {
    val marks = listOf(
      ImageMark(ImageMarkKind.Pin, 0.5, 0.5, note = "  too tight "),
      ImageMark(ImageMarkKind.Box, 0.0, 0.0, 1.0, 1.0),
      ImageMark(ImageMarkKind.Arrow, 0.1, 0.1, 0.2, 0.2, note = "this one"),
    )
    assertEquals(
      "[Annotated image 2: the numbers below are drawn on it]\n1. Pin: too tight\n2. Box\n3. Arrow: this one",
      ImageEditNotes.notes(marks, index = 2),
    )
  }

  @Test
  fun noMarksSendNoNotes() {
    assertNull(ImageEditNotes.notes(emptyList(), 1))
  }

  @Test
  fun rotatingLeftTurnsEveryCoordinate() {
    val edits = ImageEdits(
      crop = EditRect(0.1, 0.2, 0.5, 0.4),
      marks = listOf(
        ImageMark(ImageMarkKind.Pin, 1.0, 0.0, id = "p"),
        ImageMark(ImageMarkKind.Box, 0.1, 0.2, 0.3, 0.4, id = "b"),
        ImageMark(ImageMarkKind.Arrow, 0.2, 0.1, 0.5, 0.3, id = "a"),
      ),
      strokes = listOf(ImageStroke(listOf(EditPoint(0.0, 0.0)), id = "s")),
      redactions = listOf(EditRect(0.0, 0.0, 0.5, 0.25)),
    )
    val rotated = edits.rotatedLeft()
    assertEquals(90, rotated.rotation)
    // The top-right corner becomes the top-left.
    assertEquals(0.0 to 0.0, rotated.marks[0].x to rotated.marks[0].y)
    assertRect(EditRect(0.2, 0.6, 0.4, 0.3), rotated.marks[1].let { EditRect(it.x, it.y, it.width, it.height) })
    val arrow = rotated.marks[2]
    assertEquals(0.1, arrow.x, 1e-9)
    assertEquals(0.8, arrow.y, 1e-9)
    // Head (0.7, 0.4) → (0.4, 0.3).
    assertEquals(0.4, arrow.x + arrow.width, 1e-9)
    assertEquals(0.3, arrow.y + arrow.height, 1e-9)
    assertEquals(EditPoint(0.0, 1.0), rotated.strokes[0].points[0])
    assertRect(EditRect(0.2, 0.4, 0.4, 0.5), rotated.crop!!)
    assertRect(EditRect(0.0, 0.5, 0.25, 0.5), rotated.redactions[0])
  }

  @Test
  fun fourTurnsComeBackToTheStart() {
    val edits = ImageEdits(
      crop = EditRect(0.1, 0.2, 0.5, 0.4),
      marks = listOf(ImageMark(ImageMarkKind.Arrow, 0.2, 0.1, 0.5, 0.3, id = "a")),
    )
    val back = edits.rotatedLeft().rotatedLeft().rotatedLeft().rotatedLeft()
    assertEquals(0, back.rotation)
    assertRect(edits.crop!!, back.crop!!)
    assertEquals(edits.marks[0].x, back.marks[0].x, 1e-9)
    assertEquals(edits.marks[0].width, back.marks[0].width, 1e-9)
    assertEquals(edits.marks[0].height, back.marks[0].height, 1e-9)
  }

  @Test
  fun marksOutsideTheCropAreDroppedOnDone() {
    val edits = ImageEdits(
      crop = EditRect(0.0, 0.0, 0.5, 0.5),
      marks = listOf(
        ImageMark(ImageMarkKind.Pin, 0.25, 0.25, id = "in"),
        ImageMark(ImageMarkKind.Pin, 0.75, 0.75, id = "out"),
        // A box dragged up-left from outside: its badge is its top-left, inside.
        ImageMark(ImageMarkKind.Box, 0.8, 0.8, -0.7, -0.7, id = "box"),
      ),
    )
    assertEquals(1, edits.marksOutsideCrop)
    assertEquals(listOf("in", "box"), edits.committed().marks.map { it.id })
  }

  @Test
  fun rotatedSizeSwapsOnQuarterTurns() {
    assertEquals(30 to 20, ImageEdits(rotation = 90).rotatedSize(20, 30))
    assertEquals(20 to 30, ImageEdits(rotation = 180).rotatedSize(20, 30))
  }

  @Test
  fun historyUndoesAndRedoesWholeEdits() {
    val history = ImageEditHistory(ImageEdits())
    assertFalse(history.canUndo)
    val pinned = ImageEdits(marks = listOf(ImageMark(ImageMarkKind.Pin, 0.5, 0.5, id = "p")))
    history.apply(pinned)
    history.replace(pinned.copy(marks = listOf(pinned.marks[0].copy(note = "typed"))))
    assertTrue(history.canUndo)
    history.undo()
    assertTrue(history.current.isEmpty)
    history.redo()
    assertEquals("p", history.current.marks.single().id)
    history.undo()
    history.apply(ImageEdits(rotation = 90))
    assertFalse(history.canRedo)
  }

  @Test
  fun editsRoundTripThroughJson() {
    val edits = ImageEdits(
      rotation = 270,
      crop = EditRect(0.1, 0.1, 0.5, 0.5),
      marks = listOf(ImageMark(ImageMarkKind.Arrow, 0.1, 0.2, 0.3, 0.4, "note", id = "a")),
      strokes = listOf(ImageStroke(listOf(EditPoint(0.1, 0.2)), id = "s")),
      redactions = listOf(EditRect.full),
    )
    val json = Json.encodeToString(ImageEdits.serializer(), edits)
    assertTrue("\"kind\":\"arrow\"" in json)
    assertEquals(edits, Json.decodeFromString(ImageEdits.serializer(), json))
  }

  private fun assertRect(expected: EditRect, actual: EditRect) {
    assertEquals(expected.x, actual.x, 1e-9)
    assertEquals(expected.y, actual.y, 1e-9)
    assertEquals(expected.width, actual.width, 1e-9)
    assertEquals(expected.height, actual.height, 1e-9)
  }
}
