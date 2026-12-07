package dev.houwert.argus.desktopkit.devices

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.devices.DeviceScreen
import dev.houwert.argus.app.screens.devices.DevicesScreen
import dev.houwert.argus.app.screens.devices.ScreenshotSaver
import dev.houwert.argus.kit.protocol.generated.RemoteDevice
import dev.houwert.argus.kit.protocol.generated.RemoteDevicePlatform
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext

/**
 * What this computer can show: Android emulators and phones, and iOS simulators only from a paired
 * Mac device host (or EAS), since Windows and Linux can't run them. With no such host the iOS
 * section never appears.
 */
fun showsOnThisPlatform(device: RemoteDevice): Boolean =
  device.platform != RemoteDevicePlatform.ios || device.deviceHostLabel != null

/** Device screenshots go to Pictures/[appName] in the home folder. */
fun picturesSaver(appName: String) = ScreenshotSaver("Save to Pictures") { png ->
  withContext(Dispatchers.IO) {
    runCatching {
      val folder = File(System.getProperty("user.home"), "Pictures/$appName").apply { mkdirs() }
      File(folder, "$appName device ${System.currentTimeMillis()}.png").writeBytes(png)
    }.isSuccess
  }
}

/** The device each panel (keyed by session) shows, kept while its tab is away. */
class DevicePicks {
  private val _picks = MutableStateFlow<Map<String, Route.Device>>(emptyMap())
  val picks: StateFlow<Map<String, Route.Device>> = _picks.asStateFlow()

  fun pick(key: String, device: Route.Device?) {
    _picks.update { if (device == null) it - key else it + (key to device) }
  }
}

/** A panel's device: pick one from the list, then it streams here, with touch, keys and its tools. */
@Composable
fun DeviceTab(picks: DevicePicks, key: String, saver: ScreenshotSaver) {
  val picked by picks.picks.collectAsState()
  when (val device = picked[key]) {
    null -> DevicesScreen(::showsOnThisPlatform, onOpen = { picks.pick(key, it) })
    else -> DeviceScreen(device, saver, onLeave = { picks.pick(key, null) })
  }
}
