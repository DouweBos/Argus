package dev.houwert.argus.desktop.settings

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.kit.protocol.EmptyParams
import dev.houwert.argus.kit.protocol.generated.AppSettings
import dev.houwert.argus.kit.protocol.generated.AppSettingsTheme
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.ui.theme.ThemePreference
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The host's `app-settings.json`, what the Settings window edits. A change sends only the fields
 * it sets (the host merges them) and keeps what the host saved.
 */
class AppSettingsModel(private val host: HostStore) {
  private val _settings = MutableStateFlow<AppSettings?>(null)
  val settings: StateFlow<AppSettings?> = _settings.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()

  suspend fun load() {
    val backend = host.liveBackend ?: return
    runCatching { backend.request(Commands.GetAppSettings, EmptyParams()) }
      .onSuccess { _settings.value = it }
      .onFailure { _error.value = HostStore.describe(it) }
  }

  suspend fun update(patch: AppSettings) {
    val backend = host.liveBackend ?: return
    runCatching { backend.request(Commands.SetAppSettings, CommandsTypes.SetAppSettingsParams(patch)) }
      .onSuccess { _settings.value = it; _error.value = null }
      .onFailure { _error.value = HostStore.describe(it) }
  }

  companion object {
    fun theme(settings: AppSettings?): ThemePreference = when (settings?.theme) {
      AppSettingsTheme.light -> ThemePreference.Light
      AppSettingsTheme.dark -> ThemePreference.Dark
      else -> ThemePreference.System
    }

    fun wire(theme: ThemePreference): AppSettingsTheme = when (theme) {
      ThemePreference.Light -> AppSettingsTheme.light
      ThemePreference.Dark -> AppSettingsTheme.dark
      ThemePreference.System -> AppSettingsTheme.system
    }
  }
}
