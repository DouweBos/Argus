package dev.houwert.argus.desktop.project

import dev.houwert.argus.core.projectconfig.ArgusConfigDraft
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.refreshClaudeAccounts
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.ProjectConfig
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.kit.protocol.generated.UserProjectSettings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.JsonElement

/** One project's settings sheet: the config draft over the stored config, and the personal branch prefix. */
class ProjectSettingsModel(private val host: HostStore, val repoRoot: String) {
  private var raw: Map<String, JsonElement> = emptyMap()
  private var initial = ArgusConfigDraft()
  private var initialPrefix = ""
  private val _draft = MutableStateFlow(ArgusConfigDraft())
  val draft: StateFlow<ArgusConfigDraft> = _draft.asStateFlow()
  val branchPrefix = MutableStateFlow("")
  private val _loaded = MutableStateFlow(false)
  val loaded: StateFlow<Boolean> = _loaded.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()

  /** The computer's Claude accounts, for the project's default account. */
  val claudeAccounts: StateFlow<List<RemoteClaudeAccount>?> get() = host.claudeAccounts

  fun edit(change: (ArgusConfigDraft) -> ArgusConfigDraft) {
    _draft.value = change(_draft.value)
  }

  val isDirty: Boolean get() = _draft.value.editedKeys(initial, raw).isNotEmpty() || branchPrefix.value.trim() != initialPrefix

  suspend fun load() {
    val backend = host.liveBackend ?: return
    try {
      apply(backend.request(Commands.GetProjectConfig, CommandsTypes.GetProjectConfigParams(repoRoot)))
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    }
    runCatching { backend.request(Commands.GetUserProjectSettings, CommandsTypes.GetUserProjectSettingsParams(repoRoot)) }.getOrNull()?.let {
      initialPrefix = it.branchPrefix.orEmpty()
      branchPrefix.value = initialPrefix
    }
    if (host.claudeAccounts.value == null) host.refreshClaudeAccounts()
    _loaded.value = true
  }

  /** Saves the project's config and the branch prefix; the edited key count, or null on failure. */
  suspend fun save(): Int? {
    val backend = host.liveBackend ?: return null
    _error.value = null
    val draft = _draft.value
    val edited = draft.editedKeys(initial, raw)
    val prefix = branchPrefix.value.trim()
    return try {
      val autoFetchChanged = draft.autoFetchMinutes != initial.autoFetchMinutes
      if (edited.isNotEmpty()) apply(backend.request(Commands.SaveProjectConfig, CommandsTypes.SaveProjectConfigParams(repoRoot, draft.applied(raw))))
      if (autoFetchChanged) {
        // Re-arms the fetch timer for open sessions now, not on next launch.
        backend.request(Commands.GitReconfigureAutoFetch, CommandsTypes.GitReconfigureAutoFetchParams(repoRoot, draft.autoFetchMinutes.takeIf { it > 0 }?.toDouble()))
      }
      if (prefix != initialPrefix) {
        backend.request(Commands.SetUserProjectSettings, CommandsTypes.SetUserProjectSettingsParams(repoRoot, UserProjectSettings(branchPrefix = prefix)))
        initialPrefix = prefix
      }
      edited.size
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
      null
    }
  }

  private fun apply(project: ProjectConfig) {
    raw = project.config
    initial = ArgusConfigDraft.from(raw)
    _draft.value = initial
  }
}
