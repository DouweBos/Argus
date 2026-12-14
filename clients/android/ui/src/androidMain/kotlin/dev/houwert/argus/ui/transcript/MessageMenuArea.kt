package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback

/** A long press opens the message's actions in a sheet. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal actual fun PlatformMessageMenuArea(
  actions: List<MessageMenuAction>,
  onPick: (MessageMenuAction) -> Unit,
  modifier: Modifier,
  content: @Composable () -> Unit,
) {
  var open by remember { mutableStateOf(false) }
  val haptics = LocalHapticFeedback.current
  Box(
    modifier.combinedClickable(
      interactionSource = remember { MutableInteractionSource() },
      indication = null,
      onClick = {},
      onLongClickLabel = "Message actions",
      onLongClick = {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        open = true
      },
    ),
  ) { content() }
  if (open) MessageActionsSheet(actions, onPick = onPick, onDismiss = { open = false })
}
