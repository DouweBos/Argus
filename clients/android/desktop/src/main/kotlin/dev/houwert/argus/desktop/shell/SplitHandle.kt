package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.theme.ArgusTheme
import java.awt.Cursor

/** The rule between two panels; dragging it hands [onDrag] the move in dp. */
@Composable
fun SplitHandle(onDrag: (Float) -> Unit, onDragStopped: () -> Unit = {}) {
  val density = LocalDensity.current
  val state = rememberDraggableState { delta -> onDrag(with(density) { delta.toDp().value }) }
  Box(
    Modifier.width(7.dp).fillMaxHeight()
      .pointerHoverIcon(PointerIcon(Cursor(Cursor.E_RESIZE_CURSOR)))
      .draggable(state, Orientation.Horizontal, onDragStopped = { onDragStopped() }),
    contentAlignment = Alignment.Center,
  ) {
    Box(Modifier.width(1.dp).fillMaxHeight().background(ArgusTheme.colors.border))
  }
}
