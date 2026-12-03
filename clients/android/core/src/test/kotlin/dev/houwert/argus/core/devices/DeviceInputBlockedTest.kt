package dev.houwert.argus.core.devices

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.RemoteDeviceState
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.Test

class DeviceInputBlockedTest {
  private fun decode(json: String) = ProtocolJson.json.decodeFromString(RemoteDeviceState.serializer(), json)

  @Test fun deviceHubsHoldIsRead() {
    assertTrue(decode("""{"device_id":"A","orientation":"portrait","input_blocked":"device_hub"}""").isHeldByDeviceHub)
  }

  @Test fun anOlderComputerThatNeverSaysIsNotHeld() {
    assertFalse(decode("""{"device_id":"A","orientation":"portrait"}""").isHeldByDeviceHub)
    assertFalse(decode("""{"device_id":"A","orientation":"portrait","input_blocked":null}""").isHeldByDeviceHub)
  }
}
