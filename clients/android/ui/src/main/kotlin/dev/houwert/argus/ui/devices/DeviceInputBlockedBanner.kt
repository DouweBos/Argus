package dev.houwert.argus.ui.devices

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.theme.Tone

const val DEVICE_HUB_BLOCKED_MESSAGE =
  "Xcode's DeviceHub is holding this simulator, so taps don't reach it. Quit DeviceHub, then restart the simulator."

/** Xcode's DeviceHub took the simulator's input: say why taps vanish, and offer the restart that frees it. Null [onRestart] only explains. */
@Composable
fun DeviceInputBlockedBanner(restarting: Boolean, onRestart: (() -> Unit)?, modifier: Modifier = Modifier) {
  val offersRestart = onRestart != null && !restarting
  Banner(
    DEVICE_HUB_BLOCKED_MESSAGE,
    modifier,
    tone = Tone.Warning,
    title = if (restarting) "Restarting the simulator" else null,
    actionLabel = if (offersRestart) "Restart simulator" else null,
    onAction = if (offersRestart) onRestart else null,
  )
}
