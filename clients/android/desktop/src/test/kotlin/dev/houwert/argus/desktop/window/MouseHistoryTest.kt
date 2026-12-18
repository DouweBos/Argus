package dev.houwert.argus.desktop.window

import androidx.compose.ui.input.pointer.PointerButton
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class MouseHistoryTest {
  @Test fun sideButtonsStepBackAndForward() {
    assertEquals(HistoryDirection.Back, historyDirection(PointerButton.Back))
    assertEquals(HistoryDirection.Forward, historyDirection(PointerButton.Forward))
    assertNull(historyDirection(PointerButton.Primary))
    assertNull(historyDirection(PointerButton.Tertiary))
    assertNull(historyDirection(null))
  }
}
