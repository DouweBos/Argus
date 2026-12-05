package dev.houwert.argus.desktop.runtime.devices

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.devices.DeviceScreen
import dev.houwert.argus.app.screens.devices.DevicesScreen
import dev.houwert.argus.app.screens.devices.ScreenshotSaver
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.kit.protocol.generated.RemoteDevice
import dev.houwert.argus.kit.protocol.generated.RemoteDevicePlatform
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * What this computer can show: Android emulators and phones, and iOS simulators only from a paired
 * Mac device host (or EAS), since Windows and Linux can't run them. With no such host the iOS
 * section never appears.
 */
fun showsOnThisPlatform(device: RemoteDevice): Boolean =
  device.platform != RemoteDevicePlatform.ios || device.deviceHostLabel != null

/** Device screenshots go to Pictures/Argus in the home folder. */
val picturesSaver = ScreenshotSaver("Save to Pictures") { png ->
  withContext(Dispatchers.IO) {
    runCatching {
      val folder = File(System.getProperty("user.home"), "Pictures/Argus").apply { mkdirs() }
      File(folder, "Argus device ${System.currentTimeMillis()}.png").writeBytes(png)
    }.isSuccess
  }
}

/** The runtime panel's device: pick one from the list, then it streams here, with touch, keys and its tools. */
@Composable
fun DeviceTab(scope: RuntimeTabScope) {
  val services = remember(scope.context.host) { RuntimeServices.of(scope.context.host) }
  val key = scope.sessionId ?: "global"
  val picks by services.devicePicks.collectAsState()
  when (val picked = picks[key]) {
    null -> DevicesScreen(::showsOnThisPlatform, onOpen = { services.pickDevice(key, it) })
    else -> DeviceScreen(picked, picturesSaver, onLeave = { services.pickDevice(key, null) })
  }
}

/** `/devices` and `/devices/:platform/:deviceKey` in the center. */
@Composable
fun DevicesCenter(host: HostStore, route: ArgusRoute) {
  val devices by host.devices.collectAsState()
  if (route is ArgusRoute.Device) {
    val device = devices.firstOrNull { it.id == route.deviceKey }
    DeviceScreen(Route.Device(route.deviceKey, route.platform, device?.name ?: "Device", device?.isTv ?: false), picturesSaver)
  } else {
    DevicesScreen(::showsOnThisPlatform)
  }
}
