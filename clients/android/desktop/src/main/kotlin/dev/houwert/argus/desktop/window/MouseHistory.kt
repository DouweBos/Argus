package dev.houwert.argus.desktop.window

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerButton
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import dev.houwert.argus.desktop.DesktopModel

/** A mouse's side buttons step back and forward, as in a browser and the Mac app. */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.mouseHistory(model: DesktopModel): Modifier =
  // The initial pass sees the release before a view under the pointer can take it.
  onPointerEvent(PointerEventType.Release, PointerEventPass.Initial) { event ->
    when (historyDirection(event.button)) {
      HistoryDirection.Back -> model.goBack()
      HistoryDirection.Forward -> model.goForward()
      null -> return@onPointerEvent
    }
    event.changes.forEach { it.consume() }
  }

enum class HistoryDirection { Back, Forward }

fun historyDirection(button: PointerButton?): HistoryDirection? = when (button) {
  PointerButton.Back -> HistoryDirection.Back
  PointerButton.Forward -> HistoryDirection.Forward
  else -> null
}
