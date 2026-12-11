package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.material3.DropdownMenu
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isSecondaryPressed
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity

/** A right-click menu at the pointer, holding the same items a phone shows on a long press. */
@OptIn(ExperimentalComposeUiApi::class, ExperimentalFoundationApi::class)
@Composable
fun ContextMenuBox(
  modifier: Modifier = Modifier,
  menu: (@Composable ColumnScope.(dismiss: () -> Unit) -> Unit)?,
  content: @Composable () -> Unit,
) {
  var at by remember { mutableStateOf<DpOffset?>(null) }
  var height by remember { mutableStateOf(0) }
  val density = LocalDensity.current
  Box(
    modifier.onSizeChanged { height = it.height }.onPointerEvent(PointerEventType.Press) { event ->
      // The innermost box's menu wins: a row's, not the list's around it.
      if (menu != null && event.buttons.isSecondaryPressed && event.changes.none { it.isConsumed }) {
        val position = event.changes.firstOrNull()?.position ?: return@onPointerEvent
        at = with(density) { DpOffset(position.x.toDp(), position.y.toDp()) }
        event.changes.forEach { it.consume() }
      }
    },
  ) {
    content()
    val offset = at
    if (menu != null && offset != null) {
      // The menu anchors under the box; lift it to where the click was.
      val lift = with(density) { height.toDp() }
      DropdownMenu(true, { at = null }, offset = DpOffset(offset.x, offset.y - lift)) { menu { at = null } }
    }
  }
}
