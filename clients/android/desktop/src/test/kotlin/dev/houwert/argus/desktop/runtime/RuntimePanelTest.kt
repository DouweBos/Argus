package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.desktop.runtime.browser.BrowserPreset
import dev.houwert.argus.desktop.runtime.devices.showsOnThisPlatform
import dev.houwert.argus.kit.protocol.generated.BrowserPresetConfig
import dev.houwert.argus.kit.protocol.generated.RemoteDevice
import dev.houwert.argus.kit.protocol.generated.RemoteDevicePlatform
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RuntimePanelTest {
  @Test fun aRunsPortsComeFromItsPortVariables() {
    assertEquals(listOf(3000, 8081), ports(listOf("PORT" to "3000", "METRO_PORT" to "8081", "HOST" to "0.0.0.0", "API_PORT" to "3000", "BAD_PORT" to "99999")))
  }

  @Test fun iosSimulatorsShowOnlyFromADeviceHost() {
    fun device(platform: RemoteDevicePlatform, host: String?) = RemoteDevice("d", platform, "Phone", booted = true, isTv = false, capturing = false, deviceHostLabel = host)
    assertTrue(showsOnThisPlatform(device(RemoteDevicePlatform.android, null)))
    assertFalse(showsOnThisPlatform(device(RemoteDevicePlatform.ios, null)))
    assertTrue(showsOnThisPlatform(device(RemoteDevicePlatform.ios, "Studio Mac")))
  }

  @Test fun addressesGetASchemeAndPresetsResolve() {
    assertEquals("http://localhost:3000", BrowserPreset.normalize(" localhost:3000 "))
    assertEquals("https://example.com", BrowserPreset.normalize("example.com"))
    assertEquals("http://a.dev", BrowserPreset.normalize("http://a.dev"))
    val custom = BrowserPreset.custom(listOf(BrowserPresetConfig(800.0, "kiosk", width = 600.0), BrowserPresetConfig(1.0, "mobile", width = 1.0)))
    assertEquals(listOf("kiosk"), custom.map { it.id })
    assertTrue(custom.single().mobile)
    assertEquals("desktop", BrowserPreset.resolve("gone", custom).id)
  }
}
