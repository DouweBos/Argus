package dev.houwert.argus.desktop.onboarding

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.core.stores.observeIpc
import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.PrereqId
import dev.houwert.argus.kit.protocol.generated.PrereqResult
import dev.houwert.argus.kit.protocol.generated.PrereqStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** What Argus needs on this computer: the host's checks (Git, Claude Code) as they stream in. */
class PrereqModel(private val host: HostStore) {
  private val _results = MutableStateFlow<Map<PrereqId, PrereqResult>>(emptyMap())
  val results: StateFlow<Map<PrereqId, PrereqResult>> = _results.asStateFlow()
  private val _fixing = MutableStateFlow<PrereqId?>(null)
  val fixing: StateFlow<PrereqId?> = _fixing.asStateFlow()
  private val _fixError = MutableStateFlow<String?>(null)
  val fixError: StateFlow<String?> = _fixError.asStateFlow()
  private val unsubscribe = host.observeIpc { channel, args, _ ->
    if (channel != "onboarding:prereq_update") return@observeIpc
    runCatching { ProtocolJson.decode(PrereqResult.serializer(), args.firstOrNull()) }.getOrNull()?.let { result ->
      _results.update { it + (result.id to result) }
    }
  }

  suspend fun run(ids: List<PrereqId> = CORE) {
    val backend = host.liveBackend ?: return
    _results.update { current -> current + ids.associateWith { PrereqResult(it, PrereqStatus.running) } }
    runCatching { backend.request(Commands.OnboardingCheckPrereqs, CommandsTypes.OnboardingCheckPrereqsParams(ids)) }
      .onSuccess { found -> _results.update { it + found.associateBy { r -> r.id } } }
      .onFailure { _results.update { current -> current.filterValues { it.status != PrereqStatus.running } } }
  }

  /** The host's one-click fix, then that check again. */
  suspend fun fix(id: PrereqId, gitName: String? = null, gitEmail: String? = null): Boolean {
    val backend = host.liveBackend ?: return false
    _fixing.value = id
    _fixError.value = null
    val outcome = runCatching { backend.request(Commands.OnboardingRunFixer, CommandsTypes.OnboardingRunFixerParams(id, gitName, gitEmail)) }.getOrNull()
    if (outcome?.ok != true) _fixError.value = outcome?.error ?: "The fix didn't finish."
    DesktopTelemetry.capture(DesktopTelemetryEvent.PrereqFixed(id.rawValue, outcome?.ok == true))
    _fixing.value = null
    run(listOf(id))
    return outcome?.ok == true
  }

  fun close() = unsubscribe()

  companion object {
    /** The checks every computer needs; devices and simulators are optional and live with Devices. */
    val CORE = listOf(PrereqId.gitCli, PrereqId.gitIdentity, PrereqId.claudeCli, PrereqId.claudeAuth)

    fun title(id: PrereqId, os: DesktopShell.Os = DesktopShell.os): String = when (id) {
      PrereqId.gitCli -> if (os == DesktopShell.Os.Windows) "Git for Windows" else "Git"
      PrereqId.gitIdentity -> "Git name and email"
      PrereqId.claudeCli -> "Claude Code"
      PrereqId.claudeAuth -> "Claude sign-in"
      else -> id.rawValue
    }

    /** Where to install what the host can't fix itself; null when it can, or there's nothing to get. */
    fun installUrl(id: PrereqId, os: DesktopShell.Os = DesktopShell.os): String? = when (id) {
      PrereqId.gitCli -> if (os == DesktopShell.Os.Windows) "https://git-scm.com/download/win" else "https://git-scm.com/downloads"
      PrereqId.claudeCli -> "https://docs.claude.com/en/docs/claude-code/setup"
      else -> null
    }
  }
}
