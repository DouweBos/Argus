package dev.houwert.argus.core.devices

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.DeviceAppearance
import dev.houwert.argus.kit.protocol.generated.DeviceColorFilter
import dev.houwert.argus.kit.protocol.generated.DevicePermission
import dev.houwert.argus.kit.protocol.generated.DevicePermissionChange
import dev.houwert.argus.kit.protocol.generated.DeviceTextSize
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolRequest
import dev.houwert.argus.kit.protocol.generated.DeviceToolState
import dev.houwert.argus.kit.protocol.generated.HostFeatures
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemotePlatform
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The Device Tools sheet's state for one device: appearance, text size, location, permissions,
 * the foreground app, push and radios. Mirrors the iPhone's DeviceToolsModel.
 */
class DeviceToolsModel(
  private val backend: () -> HostBackend?,
  val deviceId: String,
  val platform: RemotePlatform,
) {
  constructor(host: HostStore, deviceId: String, platform: RemotePlatform) : this({ host.backend }, deviceId, platform)

  private val _state = MutableStateFlow<DeviceToolState?>(null)
  val state: StateFlow<DeviceToolState?> = _state.asStateFlow()
  private val _running = MutableStateFlow<DeviceToolAction?>(null)
  /** The action in flight; the sheet disables everything while one runs. */
  val running: StateFlow<DeviceToolAction?> = _running.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()
  private val _notice = MutableStateFlow<String?>(null)
  /** One line after an action without visible state, like a sent push. */
  val notice: StateFlow<String?> = _notice.asStateFlow()

  private val _screenshot = MutableStateFlow<ByteArray?>(null)
  /** PNG of the last Screenshot, until the sheet closes. */
  val screenshot: StateFlow<ByteArray?> = _screenshot.asStateFlow()
  private val _capturing = MutableStateFlow(false)
  val capturing: StateFlow<Boolean> = _capturing.asStateFlow()

  /** Lock/power and volume, which have no place on the device's button bar. */
  val hardwareButtons: List<Pair<String, String>>
    get() = if (platform == RemotePlatform.ios) {
      listOf("ios_power" to "Lock", "ios_volume_up" to "Volume Up", "ios_volume_down" to "Volume Down")
    } else {
      listOf("power" to "Power", "volume_up" to "Volume Up", "volume_down" to "Volume Down")
    }

  suspend fun press(button: String) {
    val backend = backend() ?: return
    try {
      backend.request(Methods.DevicesButton, MethodsTypes.DevicesButtonParams(deviceId, platform, button))
      _error.value = null
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    }
  }

  suspend fun takeScreenshot() {
    val backend = backend() ?: return
    if (_capturing.value) return
    _capturing.value = true
    try {
      val png = backend.request(Methods.DevicesScreenshot, MethodsTypes.DevicesScreenshotParams(deviceId, platform)).png
      _screenshot.value = java.util.Base64.getDecoder().decode(png)
      _error.value = null
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    } finally {
      _capturing.value = false
    }
  }

  fun supports(action: DeviceToolAction): Boolean = _state.value?.supported?.contains(action) == true

  suspend fun load() {
    val backend = backend() ?: return
    try {
      _state.value = backend.request(Methods.DevicesToolState, MethodsTypes.DevicesToolStateParams(deviceId, platform)).state
      _error.value = null
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    }
  }

  suspend fun run(request: DeviceToolRequest): Boolean {
    val backend = backend() ?: return false
    if (_running.value != null) return false
    _running.value = request.action
    _notice.value = null
    return try {
      _state.value = backend.request(Methods.DevicesTool, MethodsTypes.DevicesToolParams(deviceId, platform, request)).state
      _error.value = null
      _notice.value = notice(request)
      true
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
      false
    } finally {
      _running.value = null
    }
  }

  suspend fun setAppearance(value: DeviceAppearance) = run(DeviceToolRequest(DeviceToolAction.appearance, appearance = value))
  suspend fun setTextSize(value: DeviceTextSize) = run(DeviceToolRequest(DeviceToolAction.textSize, textSize = value))
  suspend fun setColorFilter(value: DeviceColorFilter) = run(DeviceToolRequest(DeviceToolAction.colorFilter, colorFilter = value))
  suspend fun setToggle(action: DeviceToolAction, enabled: Boolean) = run(DeviceToolRequest(action, enabled = enabled))
  suspend fun setLocation(latitude: Double, longitude: Double) =
    run(DeviceToolRequest(DeviceToolAction.location, latitude = latitude, longitude = longitude))
  suspend fun permission(permission: DevicePermission, change: DevicePermissionChange) =
    run(DeviceToolRequest(DeviceToolAction.permission, permission = permission, change = change))

  suspend fun push(payload: String): Boolean {
    val trimmed = payload.trim()
    return trimmed.isNotEmpty() && run(DeviceToolRequest(DeviceToolAction.push, payload = trimmed))
  }

  suspend fun openUrl(url: String): Boolean {
    val trimmed = url.trim()
    return trimmed.isNotEmpty() && run(DeviceToolRequest(DeviceToolAction.openUrl, url = trimmed))
  }

  /** Gallery and previews render the sheet without a host. */
  fun fill(state: DeviceToolState, screenshot: ByteArray? = null) {
    _state.value = state
    _screenshot.value = screenshot
  }

  companion object {
    /** Tools run on the host's own devices; a host without simulators can only refuse an iOS one. */
    fun available(platform: RemotePlatform, features: HostFeatures): Boolean =
      platform != RemotePlatform.ios || features.iosSimulators

    fun notice(request: DeviceToolRequest): String? = when (request.action) {
      DeviceToolAction.location -> "Location set"
      DeviceToolAction.clearLocation -> "Location cleared"
      DeviceToolAction.permission -> when (request.change) {
        DevicePermissionChange.grant -> "Permission granted"
        DevicePermissionChange.revoke -> "Permission revoked"
        else -> "Permission reset"
      }
      DeviceToolAction.terminateApp -> "App terminated"
      DeviceToolAction.relaunchApp -> "App relaunched"
      DeviceToolAction.push -> "Notification sent"
      DeviceToolAction.openUrl -> "URL opened"
      else -> null
    }
  }
}

/** A named place for mock location. */
data class DeviceLocationPreset(val name: String, val latitude: Double, val longitude: Double) {
  companion object {
    val all = listOf(
      DeviceLocationPreset("San Francisco", 37.7749, -122.4194),
      DeviceLocationPreset("New York", 40.7128, -74.0060),
      DeviceLocationPreset("London", 51.5074, -0.1278),
      DeviceLocationPreset("Amsterdam", 52.3676, 4.9041),
      DeviceLocationPreset("Tokyo", 35.6762, 139.6503),
    )

    /** Parses "lat, lng" (comma or space separated), in range, or null. */
    fun parse(text: String): Pair<Double, Double>? {
      val parts = text.split(',', ' ').filter { it.isNotBlank() }.mapNotNull { it.trim().toDoubleOrNull() }
      if (parts.size != 2) return null
      val (lat, lng) = parts
      return if (lat in -90.0..90.0 && lng in -180.0..180.0) lat to lng else null
    }
  }
}

/** Labels the sheet and the gallery agree on, the iPhone's words. */
object DeviceToolLabels {
  val colorFilters = DeviceColorFilter.entries

  /** The names iOS Settings uses; only simulators take colour filters. */
  fun colorFilter(filter: DeviceColorFilter): String = when (filter) {
    DeviceColorFilter.none -> "Off"
    DeviceColorFilter.grayscale -> "Grayscale"
    DeviceColorFilter.redGreen -> "Red/Green (Protanopia)"
    DeviceColorFilter.greenRed -> "Green/Red (Deuteranopia)"
    DeviceColorFilter.blueYellow -> "Blue/Yellow (Tritanopia)"
    else -> filter.rawValue
  }

  fun screenReader(platform: RemotePlatform): String = if (platform == RemotePlatform.ios) "VoiceOver" else "TalkBack"

  fun reduceMotionDetail(platform: RemotePlatform): String? =
    if (platform == RemotePlatform.android) "Turns every animation scale off." else null

  val textSizes = listOf(DeviceTextSize.small, DeviceTextSize.default, DeviceTextSize.large, DeviceTextSize.extraLarge)

  fun textSize(size: DeviceTextSize): String = when (size) {
    DeviceTextSize.small -> "Small"
    DeviceTextSize.default -> "Default"
    DeviceTextSize.large -> "Large"
    DeviceTextSize.extraLarge -> "Extra Large"
    else -> size.rawValue
  }

  fun permission(permission: DevicePermission): String = when (permission) {
    DevicePermission.camera -> "Camera"
    DevicePermission.microphone -> "Microphone"
    DevicePermission.photos -> "Photos"
    DevicePermission.contacts -> "Contacts"
    DevicePermission.calendar -> "Calendar"
    DevicePermission.location -> "Location"
    DevicePermission.notifications -> "Notifications"
    else -> permission.rawValue
  }
}
