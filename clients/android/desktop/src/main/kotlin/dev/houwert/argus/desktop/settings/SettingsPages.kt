package dev.houwert.argus.desktop.settings

import androidx.compose.ui.graphics.vector.ImageVector
import dev.houwert.argus.ui.icons.Icon

/** The Settings window's pages, as `/settings/:page` names them. The Mac's that apply here. */
enum class DesktopSettingsPage(val id: String, val title: String, val icon: ImageVector) {
  General("general", "General", Icon.gear),
  Agents("agents", "Agents", Icon.agents),
  Accounts("accounts", "Accounts", Icon.person),
  Automations("automations", "Automations", Icon.automations),
  Worktrees("worktrees", "Worktrees", Icon.drive),
  Widgets("widgets", "Widgets", Icon.widgets),
  Notifications("notifications", "Notifications", Icon.notifications),
  Remote("remote", "Remote", Icon.connection),
  DeviceHosts("device-hosts", "Device Hosts", Icon.devices),
  Keyboard("keyboard", "Keyboard", Icon.keyboard);

  companion object {
    /** The page for a route's `:page`; an unknown one opens General. Phone names (`device_hosts`) read too. */
    fun of(id: String?): DesktopSettingsPage =
      entries.firstOrNull { it.id == id || it.id == id?.replace('_', '-') } ?: General
  }
}
