package dev.houwert.argus.desktop.devicehosts

import dev.houwert.argus.kit.protocol.generated.DeviceHost
import dev.houwert.argus.kit.protocol.generated.DeviceHostInput
import dev.houwert.argus.kit.protocol.generated.DeviceHostStatus
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DeviceHostsModelTest {
  @Test
  fun aDraftSendsOnlyWhatWasTyped() {
    val draft = DeviceHostsModel.Draft(target = " dev@buildbox.lan ", port = "2222", identityFile = " ", label = "")
    assertEquals(DeviceHostInput(port = 2222.0, target = "dev@buildbox.lan"), draft.input())
    assertEquals(
      DeviceHostInput(identityFile = "~/.ssh/box", label = "Box", target = "box"),
      DeviceHostsModel.Draft(target = "box", identityFile = "~/.ssh/box", label = "Box").input(),
    )
  }

  @Test
  fun aDraftNeedsATargetAndANumericPort() {
    assertFalse(DeviceHostsModel.Draft(target = "  ").canSubmit)
    assertTrue(DeviceHostsModel.Draft(target = "box").canSubmit)
    assertNull(DeviceHostsModel.Draft(target = "box", port = "ssh").input())
  }

  @Test
  fun aRowShowsTargetPortAndKey() {
    val host = DeviceHost(id = "rh5c2e9a10", label = "Linux build box", status = DeviceHostStatus.connected, target = "dev@box")
    assertEquals("dev@box", DeviceHostsModel.targetLine(host))
    assertEquals(
      "dev@box:2222 · /k",
      DeviceHostsModel.targetLine(host.copy(port = 2222.0, identityFile = "/k")),
    )
  }
}
