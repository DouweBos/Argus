package dev.houwert.argus.desktop.shell

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.vector.ImageVector
import dev.houwert.argus.ui.components.EmptyState

/** Stands in for a panel that hasn't landed on this platform yet. */
@Composable
fun SlotPlaceholder(icon: ImageVector, title: String, message: String) {
  EmptyState(icon = icon, title = title, body = message)
}
