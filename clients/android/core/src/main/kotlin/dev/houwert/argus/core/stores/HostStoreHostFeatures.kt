package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.HostFeatures
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

/** What a host from before the flags has: those only ever ran on a Mac. */
val MacHostFeatures = HostFeatures(
  platform = "darwin",
  iosSimulators = true,
  xcode = true,
  keepAwake = true,
  macAppMirroring = true,
  handoff = true,
  macPreferences = true,
)

/** Fetch this device's grants and the computer's features; null when the computer couldn't be asked. */
suspend fun HostStore.refreshGrants(): List<String>? {
  val backend = backend ?: return null
  val result = runCatching { backend.request(Methods.DeviceCapabilities, MethodsTypes.DeviceCapabilitiesParams()) }
    .getOrNull() ?: return null
  setCapabilities(result.capabilities)
  _hostFeatures.value = result.host ?: MacHostFeatures
  return result.capabilities
}
