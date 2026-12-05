package dev.houwert.argus.ui.platform

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties

actual fun fullScreenDialogProperties(): DialogProperties = DialogProperties(usePlatformDefaultWidth = false)

actual fun androidx.compose.ui.Modifier.pointingHand(enabled: Boolean): androidx.compose.ui.Modifier =
  if (enabled) pointerHoverIcon(androidx.compose.ui.input.pointer.PointerIcon.Hand) else this

@androidx.compose.runtime.Composable
actual fun ChoiceSheet(onDismiss: () -> Unit, fullHeight: Boolean, content: @androidx.compose.runtime.Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
  val theme = dev.houwert.argus.ui.theme.ArgusTheme.colors
  val shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp)
  androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
    androidx.compose.foundation.layout.Column(
      androidx.compose.ui.Modifier.widthIn(min = 360.dp, max = 460.dp).heightIn(max = 560.dp)
        .clip(shape).background(theme.bg).border(1.dp, theme.border, shape).padding(top = 8.dp),
      content = content,
    )
  }
}
