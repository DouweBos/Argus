package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.app.screens.start.NewSessionScreen
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/** New Session over the window, as the Mac's sheet: the start composer on a new worktree. Starting closes it. */
@Composable
fun NewSessionDialog(repoRoot: String?, onDismiss: () -> Unit) {
  Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
    Box(Modifier.size(720.dp, 560.dp).clip(RoundedCornerShape(12.dp)).background(ArgusTheme.colors.bg)) {
      NewSessionScreen(repoRoot)
      FlatIconButton(Icon.close, "Close", Modifier.align(Alignment.TopEnd).padding(8.dp), size = 28.dp, onClick = onDismiss)
    }
  }
}
