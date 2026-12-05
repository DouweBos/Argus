package dev.houwert.argus.app.screens.devices

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.core.devices.AndroidPairingModel
import dev.houwert.argus.core.devices.disconnectAndroidPhone
import dev.houwert.argus.core.devices.bootDevice
import dev.houwert.argus.core.devices.bootKey
import dev.houwert.argus.core.devices.isEas
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.refreshDevices
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RemoteDevice
import dev.houwert.argus.kit.protocol.generated.RemoteDevicePlatform
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.TopBarScreen
import dev.houwert.argus.ui.components.LoadPhaseBox
import dev.houwert.argus.ui.components.MenuAction
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.OverflowMenu
import dev.houwert.argus.ui.devices.DeviceRow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Simulators and emulators on the computer: running ones open, shut-down ones boot. Polled: there is
 * no push channel for the set. [shows] narrows the list; [onOpen] takes a device instead of pushing
 * its screen, for a panel that shows it in place, which also drops the back button.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DevicesScreen(shows: (RemoteDevice) -> Boolean = { true }, onOpen: ((Route.Device) -> Unit)? = null) {
  val host = LocalAppStore.current.host
  val router = LocalRouter.current
  val allDevices by host.devices.collectAsState()
  val devices = allDevices.filter(shows)
  val open: (Route.Device) -> Unit = onOpen ?: { router.push(it) }
  val loaded by host.devicesLoaded.collectAsState()
  val connection by host.connection.collectAsState()
  val features by host.hostFeatures.collectAsState()
  val scope = rememberCoroutineScope()
  val capabilities by host.capabilities.collectAsState()
  val hasControl = "control" in capabilities
  var refreshing by remember { mutableStateOf(false) }
  // The open Pair Android Phone sheet's flow.
  var pairing by remember { mutableStateOf<AndroidPairingModel?>(null) }
  // Boot keys of the devices this screen is booting.
  var booting by remember { mutableStateOf(emptySet<String>()) }
  var actionError by remember { mutableStateOf<String?>(null) }

  fun disconnect(device: RemoteDevice) {
    actionError = null
    scope.launch {
      host.disconnectAndroidPhone(device.id)?.let { actionError = "${device.name}: $it" }
      host.refreshDevices()
    }
  }

  fun isBooting(device: RemoteDevice) = device.bootKey in booting || device.booting == true

  // Opens the device once it's up, as the Mac's Boot does.
  fun boot(device: RemoteDevice) {
    booting = booting + device.bootKey
    actionError = null
    scope.launch {
      try {
        val running = host.bootDevice(device)
        open(Route.Device(running.id, running.platform.rawValue, running.name, running.isTv))
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        actionError = "${device.name}: ${HostStore.describe(e)}"
      } finally {
        booting = booting - device.bootKey
      }
    }
  }

  LiveRefresh(enabled = connection == Transport.State.Ready) { host.refreshDevices() }

  DevicesChrome(
    onOpen == null,
    actions = {
      if (hasControl) IconBtn(Icon.pairPhone, "Pair Android Phone") { pairing = AndroidPairingModel(host) }
    },
  ) {
    LoadPhaseBox(
      loaded = loaded, error = null, isEmpty = devices.isEmpty(), modifier = Modifier.fillMaxSize(),
      loadingLabel = "Looking for devices",
      empty = {
        val body = if (features.iosSimulators) "Simulators and emulators on your computer show up here." else "Emulators on your computer show up here."
        EmptyState(Icon.devices, "No devices", body = body)
      },
    ) {
      PullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = {
          scope.launch {
            refreshing = true
            host.refreshDevices()
            refreshing = false
          }
        },
      ) {
        val groups = groups(devices)
        LazyColumn(
          Modifier.fillMaxSize(),
          contentPadding = PaddingValues(16.dp),
          verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
          item(key = "summary") {
            MutedText("${devices.size} total · ${devices.count { it.booted }} running", Modifier.padding(horizontal = 16.dp))
          }
          actionError?.let { error ->
            item(key = "error") { Banner(error, tone = Tone.Danger, onDismiss = { actionError = null }) }
          }
          items(groups, key = { it.first ?: "" }) { (label, members) ->
            // One section on the computer alone would only repeat the title.
            ListSection(header = if (groups.size > 1) label ?: "This computer" else null, dividerInset = 56.dp) {
              members.forEach { device ->
                val bootingIt = isBooting(device)
                val wireless = device.wireless == true
                if (device.booted) {
                  DeviceRow(
                    device.name, detail(device, false), true, device.isTv, device.capturing,
                    wireless = wireless,
                    onClick = { open(Route.Device(device.id, device.platform.rawValue, device.name, device.isTv)) },
                    action = if (wireless && hasControl) {
                      {
                        OverflowMenu(
                          "${device.name} actions",
                          listOf(MenuAction("Disconnect", Icon.wirelessDisconnect, destructive = true) { disconnect(device) }),
                        )
                      }
                    } else null,
                  )
                } else {
                  DeviceRow(
                    device.name, detail(device, bootingIt), false, device.isTv, device.capturing, booting = bootingIt,
                    // EAS devices start and end through their device host.
                    action = if (!hasControl || device.isEas) null else {
                      {
                        Btn(
                          if (bootingIt) "Booting" else "Boot", tone = ButtonTone.Secondary, small = true, hugs = true,
                          busy = bootingIt, enabled = !bootingIt,
                        ) { boot(device) }
                      }
                    },
                  )
                }
              }
            }
          }
        }
      }
    }
  }

  pairing?.let { model ->
    AndroidPairingSheet(model, onDismiss = { pairing = null }, onConnected = { scope.launch { host.refreshDevices() } })
  }
}

/** The computer's own devices first, then each device host; running first. */
private fun groups(devices: List<RemoteDevice>): List<Pair<String?, List<RemoteDevice>>> =
  devices.groupBy { it.deviceHostLabel }.toList().sortedBy { it.first ?: "" }
    .map { (label, members) -> label to members.sortedByDescending { it.booted } }

private fun detail(device: RemoteDevice, booting: Boolean): String {
  if (device.wireless == true) return listOfNotNull(device.runtime?.takeIf { it.isNotEmpty() }, "Wi-Fi").joinToString(" · ")
  val kind = if (device.platform == RemoteDevicePlatform.ios) "Simulator" else "Emulator"
  val runtime = device.runtime?.takeIf { it.isNotEmpty() } ?: kind
  return when {
    device.booted -> runtime
    booting -> "$runtime · Booting"
    else -> "$runtime · Stopped"
  }
}

/** The screen's top bar: a pushed screen's, or in a panel one without a back button. */
@Composable
private fun DevicesChrome(pushed: Boolean, actions: @Composable RowScope.() -> Unit, content: @Composable () -> Unit) {
  if (pushed) AppScreen("Devices", actions = actions, content = content) else TopBarScreen("Devices", actions = actions, content = content)
}
