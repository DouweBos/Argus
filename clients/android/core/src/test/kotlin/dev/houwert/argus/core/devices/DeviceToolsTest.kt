package dev.houwert.argus.core.devices

import dev.houwert.argus.core.stores.MacHostFeatures
import dev.houwert.argus.kit.protocol.generated.DeviceAppearance
import dev.houwert.argus.kit.protocol.generated.DeviceColorFilter
import dev.houwert.argus.kit.protocol.generated.DevicePermission
import dev.houwert.argus.kit.protocol.generated.DevicePermissionChange
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolRequest
import dev.houwert.argus.kit.protocol.generated.RemotePlatform
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Test

class DeviceToolsTest {
  @Test fun parsesCustomCoordinates() {
    assertEquals(52.37 to 4.89, DeviceLocationPreset.parse("52.37, 4.89"))
    assertEquals(-33.86 to 151.2, DeviceLocationPreset.parse("-33.86 151.2"))
    assertNull(DeviceLocationPreset.parse("91, 0"))
    assertNull(DeviceLocationPreset.parse("1, 181"))
    assertNull(DeviceLocationPreset.parse("Amsterdam"))
  }

  @Test fun noticesForActionsWithoutVisibleState() {
    assertEquals("Notification sent", DeviceToolsModel.notice(DeviceToolRequest(DeviceToolAction.push, payload = "hi")))
    assertEquals(
      "Permission revoked",
      DeviceToolsModel.notice(
        DeviceToolRequest(DeviceToolAction.permission, permission = DevicePermission.camera, change = DevicePermissionChange.revoke)
      ),
    )
    assertNull(DeviceToolsModel.notice(DeviceToolRequest(DeviceToolAction.appearance, appearance = DeviceAppearance.dark)))
  }

  @Test fun accessibilityLabelsFollowThePlatform() {
    assertEquals("VoiceOver", DeviceToolLabels.screenReader(RemotePlatform.ios))
    assertEquals("TalkBack", DeviceToolLabels.screenReader(RemotePlatform.android))
    assertNull(DeviceToolLabels.reduceMotionDetail(RemotePlatform.ios))
    assertEquals("Green/Red (Deuteranopia)", DeviceToolLabels.colorFilter(DeviceColorFilter.greenRed))
  }

  @Test fun iosToolsNeedAHostWithSimulators() {
    val linux = MacHostFeatures.copy(platform = "linux", iosSimulators = false)
    assertTrue(DeviceToolsModel.available(RemotePlatform.android, linux))
    assertFalse(DeviceToolsModel.available(RemotePlatform.ios, linux))
    assertTrue(DeviceToolsModel.available(RemotePlatform.ios, MacHostFeatures))
  }
}
