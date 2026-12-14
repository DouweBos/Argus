package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.DpOffset
import dev.houwert.argus.ui.platform.pointingHand

/** A right-click opens the message's actions at the pointer, as the Mac's menu does. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal actual fun PlatformMessageMenuArea(
  actions: List<MessageMenuAction>,
  onPick: (MessageMenuAction) -> Unit,
  modifier: Modifier,
  content: @Composable () -> Unit,
) {
  var at by remember { mutableStateOf<DpOffset?>(null) }
  var height by remember { mutableStateOf(0) }
  val density = LocalDensity.current
  Box(
    modifier.onSizeChanged { height = it.height }.onPointerEvent(PointerEventType.Press) { event ->
      // The innermost menu wins: a link's or code block's, not the message's around it.
      if (event.buttons.isSecondaryPressed && event.changes.none { it.isConsumed }) {
        val position = event.changes.firstOrNull()?.position ?: return@onPointerEvent
        at = with(density) { DpOffset(position.x.toDp(), position.y.toDp()) }
        event.changes.forEach { it.consume() }
      }
    },
  ) {
    content()
    val offset = at
    if (offset != null) {
      // The menu anchors under the box; lift it to where the click was.
      val lift = with(density) { height.toDp() }
      DropdownMenu(true, { at = null }, offset = DpOffset(offset.x, offset.y - lift)) {
        for ((action, label) in desktopMenuEntries(actions)) {
          DropdownMenuItem(
            { Text(label) },
            {
              at = null
              onPick(action)
            },
            modifier = Modifier.pointingHand(),
            leadingIcon = { Icon(action.icon, null) },
          )
        }
      }
    }
  }
}
