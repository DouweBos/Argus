package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import org.junit.Test

class HostFeaturesTest {
  @Test fun readsAWindowsHostsFeaturesWithItsGrants() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(
      Methods.DeviceCapabilities,
      """{"capabilities":["monitor"],"host":{"platform":"win32","ios_simulators":false,"xcode":false,"keep_awake":false,"mac_app_mirroring":false,"handoff":false,"mac_preferences":false}}""",
    )
    attach(store, backend)

    assertEquals(listOf("monitor"), store.refreshGrants())
    assertEquals("win32", store.hostFeatures.value.platform)
    assertFalse(store.hostFeatures.value.iosSimulators)
  }

  @Test fun aHostFromBeforeTheFlagsIsAMac() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.DeviceCapabilities, """{"capabilities":["monitor","control"]}""")
    attach(store, backend)

    store.refreshGrants()
    assertTrue(store.hasControl)
    assertEquals(MacHostFeatures, store.hostFeatures.value)
  }
}
