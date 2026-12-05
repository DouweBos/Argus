package dev.houwert.argus.ui.platform

import androidx.compose.ui.window.DialogProperties

/** A dialog that covers the whole window, edge to edge where the platform has edges. */
expect fun fullScreenDialogProperties(): DialogProperties

/** The pointing-hand cursor over something clickable, where there is a mouse pointer to show. */
expect fun androidx.compose.ui.Modifier.pointingHand(enabled: Boolean = true): androidx.compose.ui.Modifier

/**
 * A sheet of choices: a bottom sheet on a phone, a card over the window on the desktop, where
 * the pointer is nowhere near the bottom edge.
 */
@androidx.compose.runtime.Composable
expect fun ChoiceSheet(onDismiss: () -> Unit, fullHeight: Boolean = false, content: @androidx.compose.runtime.Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit)
