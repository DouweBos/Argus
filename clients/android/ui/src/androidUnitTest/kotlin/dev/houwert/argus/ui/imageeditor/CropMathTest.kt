package dev.houwert.argus.ui.imageeditor

import dev.houwert.argus.core.images.EditRect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CropMathTest {
  private val frame = EditRect(0.2, 0.2, 0.4, 0.4)

  @Test fun `corners win over edges, and inside moves`() {
    assertEquals(CropHandle.TopLeft, CropMath.hit(frame, 0.21, 0.19, 0.02, 0.02))
    assertEquals(CropHandle.Right, CropMath.hit(frame, 0.6, 0.4, 0.02, 0.02))
    assertEquals(CropHandle.Move, CropMath.hit(frame, 0.4, 0.4, 0.02, 0.02))
    assertNull(CropMath.hit(frame, 0.9, 0.9, 0.02, 0.02))
  }

  @Test fun `moving keeps the frame inside the image`() {
    val moved = CropMath.drag(frame, CropHandle.Move, 0.9, -0.9, null)
    assertEquals(0.6, moved.x, 1e-9)
    assertEquals(0.0, moved.y, 1e-9)
    assertEquals(0.4, moved.width, 1e-9)
  }

  @Test fun `a corner keeps the ratio, the far corner staying put`() {
    val dragged = CropMath.drag(frame, CropHandle.BottomRight, 0.2, 0.0, 1.0)
    assertEquals(0.2, dragged.x, 1e-9)
    assertEquals(0.6, dragged.width, 1e-9)
    assertEquals(0.6, dragged.height, 1e-9)
  }

  @Test fun `a ratio that would leave the image shrinks to fit`() {
    val dragged = CropMath.drag(frame, CropHandle.Right, 0.4, 0.0, 1.0)
    // Width 0.8 would need 0.8 tall about the middle (0.4), which has room for 0.8: fits exactly.
    assertEquals(0.8, dragged.width, 1e-9)
    assertEquals(0.0, dragged.y, 1e-9)
  }

  @Test fun `a frame over the whole image is no crop`() {
    assertNull(CropMath.normalized(EditRect.full))
  }
}
