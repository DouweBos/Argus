package dev.houwert.argus.desktop.runtime.devices

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.devices.DeviceScreen
import dev.houwert.argus.app.screens.devices.DevicesScreen
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.desktopkit.devices.DeviceTab
import dev.houwert.argus.desktopkit.devices.picturesSaver
import dev.houwert.argus.desktopkit.devices.showsOnThisPlatform

private val saver = picturesSaver(DesktopConfig.APP_NAME)

/** The runtime panel's device. */
@Composable
fun DeviceTab(scope: RuntimeTabScope) {
  val services = remember(scope.context.host) { RuntimeServices.of(scope.context.host) }
  DeviceTab(services.devicePicks, scope.sessionId ?: "global", saver)
}

/** `/devices` and `/devices/:platform/:deviceKey` in the center. */
@Composable
fun DevicesCenter(host: HostStore, route: ArgusRoute) {
  val devices by host.devices.collectAsState()
  if (route is ArgusRoute.Device) {
    val device = devices.firstOrNull { it.id == route.deviceKey }
    DeviceScreen(Route.Device(route.deviceKey, route.platform, device?.name ?: "Device", device?.isTv ?: false), saver)
  } else {
    DevicesScreen(::showsOnThisPlatform)
  }
}
