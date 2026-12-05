package dev.houwert.argus.ui.platform

import androidx.compose.ui.window.DialogProperties

actual fun fullScreenDialogProperties(): DialogProperties =
  DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)

actual fun androidx.compose.ui.Modifier.pointingHand(enabled: Boolean): androidx.compose.ui.Modifier = this

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@androidx.compose.runtime.Composable
actual fun ChoiceSheet(onDismiss: () -> Unit, fullHeight: Boolean, content: @androidx.compose.runtime.Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
  val theme = dev.houwert.argus.ui.theme.ArgusTheme.colors
  androidx.compose.material3.ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = fullHeight),
    containerColor = theme.bg,
    contentColor = theme.text,
    content = content,
  )
}
