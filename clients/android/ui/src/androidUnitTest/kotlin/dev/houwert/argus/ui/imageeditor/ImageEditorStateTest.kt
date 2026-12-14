package dev.houwert.argus.ui.imageeditor

import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMarkKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ImageEditorStateTest {
  private val slop = EditPoint(0.02, 0.02)

  /** A 1000 × 500 image shown at the same size. */
  private fun state(edits: ImageEdits = ImageEdits()) = ImageEditorState(edits, 1000, 500)

  private fun ImageEditorState.drag(from: EditPoint, to: EditPoint) {
    begin(from, slop)
    move(to)
    end(to, 1000f, 500f)
  }

  @Test fun `a tap drops a pin and undo takes it back`() {
    val state = state()
    assertEquals(ImageEditTool.Pin, state.tool)
    state.begin(EditPoint(0.5, 0.5), slop)
    state.end(EditPoint(0.5, 0.5), 1000f, 500f)
    assertEquals(ImageMarkKind.Pin, state.edits.marks.single().kind)
    assertTrue(state.canUndo)
    state.undo()
    assertTrue(state.edits.marks.isEmpty())
    assertTrue(state.canRedo)
  }

  @Test fun `a box, arrow, stroke or redaction shorter than 6 px is a slip`() {
    for (tool in listOf(ImageEditTool.Box, ImageEditTool.Arrow, ImageEditTool.Draw, ImageEditTool.Redact)) {
      val state = state()
      state.tool = tool
      // 5 px across on a 1000 px view.
      state.drag(EditPoint(0.5, 0.5), EditPoint(0.505, 0.5))
      assertTrue("$tool", state.edits.isEmpty)
      state.drag(EditPoint(0.5, 0.5), EditPoint(0.6, 0.6))
      assertFalse("$tool", state.edits.isEmpty)
    }
  }

  @Test fun `an arrow keeps its direction, from tail to head`() {
    val state = state()
    state.tool = ImageEditTool.Arrow
    state.drag(EditPoint(0.6, 0.6), EditPoint(0.2, 0.3))
    val arrow = state.edits.marks.single()
    assertEquals(0.6, arrow.x, 1e-9)
    assertEquals(-0.4, arrow.width, 1e-9)
    assertEquals(-0.3, arrow.height, 1e-9)
  }

  @Test fun `a crop dragged under 16 px snaps back to its last valid size`() {
    val state = state(ImageEdits(crop = EditRect(0.2, 0.2, 0.5, 0.5)))
    state.tool = ImageEditTool.Crop
    // The bottom-right corner dragged to 10 px from the top-left.
    state.drag(EditPoint(0.7, 0.7), EditPoint(0.21, 0.22))
    assertEquals(EditRect(0.2, 0.2, 0.5, 0.5), state.edits.crop)
    state.drag(EditPoint(0.7, 0.7), EditPoint(0.6, 0.6))
    assertEquals(0.4, state.edits.crop!!.width, 1e-9)
    state.undo()
    assertEquals(EditRect(0.2, 0.2, 0.5, 0.5), state.edits.crop)
  }

  @Test fun `marks outside the crop are warned about and dropped on Done`() {
    val state = state()
    state.begin(EditPoint(0.9, 0.9), slop)
    state.end(EditPoint(0.9, 0.9), 1000f, 500f)
    state.tool = ImageEditTool.Crop
    state.drag(EditPoint(1.0, 1.0), EditPoint(0.5, 0.5))
    assertEquals("1 mark is outside the crop", state.footerText(touch = false))
    assertTrue(state.result().marks.isEmpty())
  }

  @Test fun `a square aspect fits the largest square, and reset clears the crop`() {
    val state = state()
    state.tool = ImageEditTool.Crop
    state.selectAspect(CropAspect.Square)
    val crop = state.edits.crop!!
    // 500 × 500 pixels of a 1000 × 500 image.
    assertEquals(0.5, crop.width, 1e-9)
    assertEquals(1.0, crop.height, 1e-9)
    assertEquals(0.25, crop.x, 1e-9)
    state.resetCrop()
    assertNull(state.edits.crop)
  }

  @Test fun `notes change without an undo step of their own`() {
    val state = state()
    state.begin(EditPoint(0.5, 0.5), slop)
    state.end(EditPoint(0.5, 0.5), 1000f, 500f)
    val id = state.edits.marks.single().id
    state.setNote(id, "here")
    assertEquals("here", state.edits.marks.single().note)
    state.undo()
    assertTrue(state.edits.marks.isEmpty())
  }

  @Test fun `rotating swaps the image's sides`() {
    val state = state()
    state.rotateLeft()
    assertEquals(500, state.rotatedWidth)
    assertEquals(1000, state.rotatedHeight)
  }
}
