package dev.houwert.argus.desktop.devicehosts

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.kit.protocol.EmptyParams
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.DeviceHost
import dev.houwert.argus.kit.protocol.generated.DeviceHostInput
import dev.houwert.argus.kit.protocol.generated.DeviceHostTestResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * The host's SSH device hosts, which this computer adds, tests and removes itself (the phones only
 * list them): the same host commands the Mac's Settings calls.
 */
class DeviceHostsModel(private val host: HostStore) {
  private val _hosts = MutableStateFlow<List<DeviceHost>?>(null)
  val hosts: StateFlow<List<DeviceHost>?> = _hosts.asStateFlow()
  private val _results = MutableStateFlow<Map<String, DeviceHostTestResult>>(emptyMap())
  val results: StateFlow<Map<String, DeviceHostTestResult>> = _results.asStateFlow()
  private val _busy = MutableStateFlow<Set<String>>(emptySet())
  val busy: StateFlow<Set<String>> = _busy.asStateFlow()

  suspend fun load() {
    val backend = host.liveBackend ?: return
    runCatching { backend.request(Commands.ListDeviceHosts, EmptyParams()) }
      .onSuccess { _hosts.value = it }
      .onFailure { if (_hosts.value == null) _hosts.value = emptyList() }
  }

  suspend fun test(entry: DeviceHost) = working(entry.id) {
    val backend = host.liveBackend ?: return@working
    val input = DeviceHostInput(identityFile = entry.identityFile, label = entry.label, port = entry.port, target = entry.target)
    val result = runCatching { backend.request(Commands.TestDeviceHost, input) }
      .getOrElse { DeviceHostTestResult(message = HostStore.describe(it), ok = false) }
    _results.update { it + (entry.id to result) }
    load()
  }

  suspend fun remove(entry: DeviceHost) = working(entry.id) {
    val backend = host.liveBackend ?: return@working
    runCatching { backend.request(Commands.RemoveDeviceHost, CommandsTypes.RemoveDeviceHostParams(entry.id)) }
    _results.update { it - entry.id }
    load()
  }

  /** Check a draft before saving it; nothing is installed. */
  suspend fun testDraft(draft: Draft): DeviceHostTestResult {
    val input = draft.input() ?: return DeviceHostTestResult(message = PORT_ERROR, ok = false)
    val backend = host.liveBackend ?: return DeviceHostTestResult(message = "Not connected to the host.", ok = false)

    return runCatching { backend.request(Commands.TestDeviceHost, input) }
      .getOrElse { DeviceHostTestResult(message = HostStore.describe(it), ok = false) }
  }

  /** Save a draft; the error to show, or null once it's added. */
  suspend fun add(draft: Draft): String? {
    val input = draft.input() ?: return PORT_ERROR
    val backend = host.liveBackend ?: return "Not connected to the host."

    return runCatching { backend.request(Commands.AddDeviceHost, input) }
      .fold({ load(); null }, { HostStore.describe(it) })
  }

  private suspend fun working(id: String, block: suspend () -> Unit) {
    _busy.update { it + id }
    try {
      block()
    } finally {
      _busy.update { it - id }
    }
  }

  /** What the add form holds; blanks mean "use the SSH config". */
  data class Draft(val target: String = "", val port: String = "", val identityFile: String = "", val label: String = "") {
    val canSubmit: Boolean get() = target.isNotBlank()

    /** The wire input, or null when the port isn't a number. */
    fun input(): DeviceHostInput? {
      val portText = port.trim()
      val portNumber = if (portText.isEmpty()) null else portText.toIntOrNull() ?: return null

      return DeviceHostInput(
        identityFile = identityFile.trim().ifEmpty { null },
        label = label.trim().ifEmpty { null },
        port = portNumber?.toDouble(),
        target = target.trim(),
      )
    }
  }

  companion object {
    const val PORT_ERROR = "The port must be a whole number."

    /** `user@host:2222 · ~/.ssh/key`, what a row shows under its label. */
    fun targetLine(entry: DeviceHost): String = buildString {
      append(entry.target)
      entry.port?.let { append(":").append(it.toInt()) }
      entry.identityFile?.let { append(" · ").append(it) }
    }
  }
}
