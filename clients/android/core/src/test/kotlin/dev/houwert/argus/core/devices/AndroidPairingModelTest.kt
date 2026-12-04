package dev.houwert.argus.core.devices

import dev.houwert.argus.core.devices.AndroidPairingModel.Step
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.AndroidWirelessService
import dev.houwert.argus.kit.protocol.generated.AndroidWirelessServiceKind
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import org.junit.Test

class AndroidPairingModelTest {
  private val pixel = "adb-R58M12345AB-AbCdEf"
  private val discovery =
    """{"available":true,"services":[""" +
      """{"name":"$pixel","kind":"pairing","address":"192.168.1.20:37123"},""" +
      """{"name":"adb-OTHER-x","kind":"connect","address":"192.168.1.30:5555"},""" +
      """{"name":"$pixel","kind":"connect","address":"192.168.1.20:41234"}]}"""

  private fun service(name: String, kind: AndroidWirelessServiceKind, address: String) =
    AndroidWirelessService(name, kind, address)

  @Test fun groupsServicesIntoOnePhoneEachInAdbOrder() {
    val phones = AndroidPairingModel.group(
      listOf(
        service(pixel, AndroidWirelessServiceKind.pairing, "192.168.1.20:37123"),
        service("adb-OTHER-x", AndroidWirelessServiceKind.connect, "192.168.1.30:5555"),
        service(pixel, AndroidWirelessServiceKind.connect, "192.168.1.20:41234"),
      ),
    )
    assertEquals(listOf(pixel, "adb-OTHER-x"), phones.map { it.id })
    assertEquals("192.168.1.20:37123", phones[0].pairingAddress)
    assertEquals("192.168.1.20:41234", phones[0].connectAddress)
    assertNull(phones[1].pairingAddress)
    assertEquals("R58M12345AB", phones[0].label)
    assertEquals("Pixel", AndroidPairingModel.Phone("Pixel").label)
  }

  @Test fun hostOfKeepsTheIp() {
    assertEquals("192.168.1.20", AndroidPairingModel.hostOf("192.168.1.20:37123"))
    assertNull(AndroidPairingModel.hostOf("192.168.1.20"))
    assertNull(AndroidPairingModel.hostOf(":37123"))
  }

  @Test fun choosingAPairedPhoneGoesStraightToConnect() {
    val model = AndroidPairingModel(null)
    model.choose(AndroidPairingModel.Phone("adb-OTHER-x", connectAddress = "192.168.1.30:5555"))
    assertEquals(Step.Connect, model.state.value.step)
    assertEquals("192.168.1.30:5555", model.state.value.connectAddress)
  }

  @Test fun pairingPrefillsTheSamePhonesConnectAddress() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.DevicesAndroidDiscover, discovery)
    backend.reply(Methods.DevicesAndroidPair, """{"accepted":true}""")
    attach(store, backend)
    val model = AndroidPairingModel(store)

    model.discoverOnce()
    model.choose(model.state.value.phones.first())
    assertFalse(model.state.value.canPair)
    model.setPairingCode("123 456")
    assertTrue(model.state.value.canPair)
    model.pair()

    val params = assertNotNull(backend.params(Methods.DevicesAndroidPair))
    assertEquals("192.168.1.20:37123", params.string("address"))
    assertEquals("123456", params.string("pairing_code"))
    val state = model.state.value
    assertEquals(Step.Connect, state.step)
    assertEquals("192.168.1.20:41234", state.connectAddress)
    assertEquals("", state.pairingCode)
  }

  @Test fun pairingAnUnlistedPhoneKeepsItsIpForTheConnectAddress() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.DevicesAndroidPair, """{"accepted":true}""")
    attach(store, backend)
    val model = AndroidPairingModel(store)

    model.setPairingAddress(" 10.0.0.5:40001 ")
    model.setPairingCode("654321")
    model.pair()

    assertEquals("10.0.0.5:", model.state.value.connectAddress)
  }

  @Test fun aRefusedConnectKeepsTheStepAndShowsWhy() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.fail(Methods.DevicesAndroidConnect)
    attach(store, backend)
    val model = AndroidPairingModel(store)

    model.skipToConnect()
    model.setConnectAddress("10.0.0.5:5555")
    model.connect()

    assertEquals(Step.Connect, model.state.value.step)
    assertEquals("scripted failure", model.state.value.error)
    assertFalse(model.state.value.busy)
  }

  @Test fun connectingFinishesWithTheSerial() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.DevicesAndroidConnect, """{"serial":"10.0.0.5:5555"}""")
    attach(store, backend)
    val model = AndroidPairingModel(store)

    model.skipToConnect()
    model.setConnectAddress("10.0.0.5:5555")
    model.connect()

    assertEquals(Step.Done, model.state.value.step)
    assertEquals("10.0.0.5:5555", model.state.value.connectedSerial)
  }
}
