package dev.houwert.argus.core.devices

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.AndroidWirelessService
import dev.houwert.argus.kit.protocol.generated.AndroidWirelessServiceKind
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Wireless debugging for an Android phone: pair with its 6-digit code, then connect. The Android
 * twin of the Mac's and iPhone's `AndroidPairingModel`. Mutate from the main dispatcher.
 */
class AndroidPairingModel(private val host: HostStore?) {
  /** One phone on the network, with whichever of its two services it advertises. */
  data class Phone(
    val id: String,
    /** Shown while "Pair device with pairing code" is open. */
    val pairingAddress: String? = null,
    /** Shown once Wireless debugging is on and the phone is paired. */
    val connectAddress: String? = null,
  ) {
    /** `adb-R58M12345AB-AbCdEf` → `R58M12345AB`. */
    val label: String
      get() {
        val parts = id.split('-')
        return if (parts.size >= 2 && parts[0] == "adb") parts[1] else id
      }
  }

  enum class Step { Pair, Connect, Done }

  data class State(
    val step: Step = Step.Pair,
    val pairingAddress: String = "",
    val pairingCode: String = "",
    val connectAddress: String = "",
    /** Null until the first discovery; false when adb has no mDNS, so addresses are typed. */
    val discoveryAvailable: Boolean? = null,
    val phones: List<Phone> = emptyList(),
    val busy: Boolean = false,
    val error: String? = null,
    /** The serial of the phone connected by this flow. */
    val connectedSerial: String? = null,
  ) {
    val canPair: Boolean get() = !busy && pairingAddress.isNotBlank() && pairingCode.count(Char::isDigit) == 6
    val canConnect: Boolean get() = !busy && connectAddress.isNotBlank()
  }

  private val _state = MutableStateFlow(State())
  val state: StateFlow<State> = _state.asStateFlow()

  /** The mDNS name of the phone being paired, to find its connect address. */
  private var pairingName: String? = null

  fun setPairingAddress(value: String) = _state.update { it.copy(pairingAddress = value) }

  fun setPairingCode(value: String) = _state.update { it.copy(pairingCode = value) }

  fun setConnectAddress(value: String) = _state.update { it.copy(connectAddress = value) }

  /** Polls mDNS while the sheet is open; phones come and go as their dialogs do. */
  suspend fun discover() {
    while (true) {
      discoverOnce()
      delay(2.seconds)
    }
  }

  suspend fun discoverOnce() {
    val backend = host?.backend ?: return
    val result = try {
      backend.request(Methods.DevicesAndroidDiscover, MethodsTypes.DevicesAndroidDiscoverParams())
    } catch (e: CancellationException) {
      throw e
    } catch (_: Exception) {
      return
    }
    applyDiscovery(result.available, result.services)
  }

  internal fun applyDiscovery(available: Boolean, services: List<AndroidWirelessService>) {
    val phones = group(services)
    _state.update { state ->
      val prefill = if (state.step == Step.Connect && state.connectAddress.isEmpty()) connectAddressOf(phones) else null
      state.copy(discoveryAvailable = available, phones = phones, connectAddress = prefill ?: state.connectAddress)
    }
  }

  /** Fill in a discovered phone: its pairing address, or its connect address once paired. */
  fun choose(phone: Phone) {
    pairingName = phone.id
    _state.update { state ->
      when {
        phone.pairingAddress != null -> state.copy(error = null, pairingAddress = phone.pairingAddress, step = Step.Pair)
        phone.connectAddress != null -> state.copy(error = null, connectAddress = phone.connectAddress, step = Step.Connect)
        else -> state.copy(error = null)
      }
    }
  }

  /** Skip pairing for a phone this computer already trusts. */
  fun skipToConnect() = _state.update { it.copy(error = null, step = Step.Connect) }

  suspend fun pair() {
    val current = _state.value
    if (!current.canPair) return
    val backend = host?.backend ?: return
    _state.update { it.copy(busy = true, error = null) }
    val address = current.pairingAddress.trim()
    try {
      backend.request(
        Methods.DevicesAndroidPair,
        MethodsTypes.DevicesAndroidPairParams(address, current.pairingCode.filter(Char::isDigit)),
      )
      _state.update { it.paired(address) }
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      _state.update { it.copy(error = HostStore.describe(e)) }
    } finally {
      _state.update { it.copy(busy = false) }
    }
  }

  private fun State.paired(address: String): State {
    val connect = when {
      connectAddress.isNotEmpty() -> connectAddress
      else -> connectAddressOf(phones) ?: hostOf(address)?.let { "$it:" }.orEmpty()
    }
    return copy(step = Step.Connect, pairingCode = "", connectAddress = connect)
  }

  suspend fun connect() {
    val current = _state.value
    if (!current.canConnect) return
    val backend = host?.backend ?: return
    _state.update { it.copy(busy = true, error = null) }
    try {
      val result = backend.request(
        Methods.DevicesAndroidConnect, MethodsTypes.DevicesAndroidConnectParams(current.connectAddress.trim()),
      )
      _state.update { it.copy(connectedSerial = result.serial, step = Step.Done) }
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      _state.update { it.copy(error = HostStore.describe(e)) }
    } finally {
      _state.update { it.copy(busy = false) }
    }
  }

  private fun connectAddressOf(phones: List<Phone>): String? =
    pairingName?.let { name -> phones.firstOrNull { it.id == name }?.connectAddress }

  companion object {
    /** One row per phone, in the order adb lists them. */
    fun group(services: List<AndroidWirelessService>): List<Phone> {
      val phones = LinkedHashMap<String, Phone>()
      for (service in services) {
        val phone = phones[service.name] ?: Phone(service.name)
        phones[service.name] =
          if (service.kind == AndroidWirelessServiceKind.pairing) phone.copy(pairingAddress = service.address)
          else phone.copy(connectAddress = service.address)
      }
      return phones.values.toList()
    }

    /** `192.168.1.20:37123` → `192.168.1.20`; so only the port is left to type after pairing. */
    fun hostOf(address: String): String? {
      val colon = address.lastIndexOf(':')
      if (colon <= 0) return null
      return address.substring(0, colon)
    }
  }
}

/** Drop a phone connected over Wi-Fi; null on success, the reason otherwise. */
suspend fun HostStore.disconnectAndroidPhone(serial: String): String? {
  val backend = backend ?: return "Not connected to the computer."
  return try {
    backend.request(Methods.DevicesAndroidDisconnect, MethodsTypes.DevicesAndroidDisconnectParams(serial))
    null
  } catch (e: CancellationException) {
    throw e
  } catch (e: Exception) {
    HostStore.describe(e)
  }
}
