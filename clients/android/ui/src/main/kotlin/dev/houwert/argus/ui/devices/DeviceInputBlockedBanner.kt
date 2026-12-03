package dev.houwert.argus.ui.devices

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.theme.Tone

const val DEVICE_HUB_BLOCKED_MESSAGE =
  "Xcode's DeviceHub is holding this simulator, so taps don't reach it. Quit DeviceHub, then restart the simulator."

/** The banner's words; an embedder for a different audience brings its own. */
data class DeviceInputBlockedCopy(val message: String, val restart: String, val restarting: String) {
  companion object {
    val Argus = DeviceInputBlockedCopy(DEVICE_HUB_BLOCKED_MESSAGE, "Restart simulator", "Restarting the simulator")
  }
}

val LocalDeviceInputBlockedCopy = staticCompositionLocalOf { DeviceInputBlockedCopy.Argus }

/** Xcode's DeviceHub took the simulator's input: say why taps vanish, and offer the restart that frees it. Null [onRestart] only explains. */
@Composable
fun DeviceInputBlockedBanner(
  restarting: Boolean,
  onRestart: (() -> Unit)?,
  modifier: Modifier = Modifier,
  copy: DeviceInputBlockedCopy = LocalDeviceInputBlockedCopy.current,
) {
  val offersRestart = onRestart != null && !restarting
  Banner(
    copy.message,
    modifier,
    tone = Tone.Warning,
    title = if (restarting) copy.restarting else null,
    actionLabel = if (offersRestart) copy.restart else null,
    onAction = if (offersRestart) onRestart else null,
  )
}
