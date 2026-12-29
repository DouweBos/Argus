package dev.houwert.argus.desktop.settings

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import dev.houwert.argus.app.screens.accounts.ClaudeAccountsScreen
import dev.houwert.argus.app.screens.settings.AutomationsSettingsPage
import dev.houwert.argus.app.screens.settings.WorktreesSettingsPage
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.devicehosts.DeviceHostsPage
import dev.houwert.argus.desktop.shell.DesktopShortcut
import dev.houwert.argus.desktopkit.update.Updater
import dev.houwert.argus.kit.protocol.generated.AppSettings
import dev.houwert.argus.kit.protocol.generated.AppSettingsDefaultPermissionMode
import dev.houwert.argus.kit.protocol.generated.AppSettingsLaunchRoute
import dev.houwert.argus.kit.protocol.generated.AppSettingsQuitWithAgentsRunning
import dev.houwert.argus.kit.protocol.generated.AppSettingsTelemetryMode
import dev.houwert.argus.kit.protocol.generated.NewAgentWorkspace
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateMode
import dev.houwert.argus.core.sessions.StartWorkspace
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.ThemePreference
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

@Composable
fun SettingsPageContent(model: DesktopModel, page: DesktopSettingsPage) {
  when (page) {
    DesktopSettingsPage.General -> GeneralPage(model)
    DesktopSettingsPage.Agents -> AgentsPage(model)
    DesktopSettingsPage.Accounts -> ClaudeAccountsScreen()
    DesktopSettingsPage.Automations -> AutomationsPage(model)
    DesktopSettingsPage.Worktrees -> WorktreesSettingsPage()
    DesktopSettingsPage.Widgets -> WidgetsSettingsPage()
    DesktopSettingsPage.Notifications -> NotificationsPage(model)
    DesktopSettingsPage.Remote -> RemotePage(model)
    DesktopSettingsPage.DeviceHosts -> DeviceHostsPage(model.deviceHosts)
    DesktopSettingsPage.Keyboard -> KeyboardPage()
  }
}

/** The settings and a way to change some of them, for the pages built on the host's app settings. */
@Composable
private fun withSettings(model: DesktopModel): Pair<AppSettings, (AppSettings) -> Unit>? {
  val settings by model.appSettings.settings.collectAsState()
  val scope = rememberCoroutineScope()
  val current = settings ?: return null
  return current to { patch -> scope.launch { model.appSettings.update(patch) } }
}

@Composable
private fun GeneralPage(model: DesktopModel) {
  val (settings, set) = withSettings(model) ?: return Text("Loading", color = ArgusTheme.colors.textMuted)
  val update by model.updater.state.collectAsState()
  val scope = rememberCoroutineScope()
  SettingsPage {
    SettingsGroup(title = "Appearance") {
      SettingsRow("Theme") {
        MenuChip("Theme", AppSettingsModel.theme(settings), ThemePreference.entries.map { PickerOption(it, it.label) }, {
          set(AppSettings(theme = AppSettingsModel.wire(it)))
        })
      }
      SettingsRow("Open on launch", description = "The screen a new window starts on.") {
        MenuChip(
          "Open on launch", settings.launchRoute ?: AppSettingsLaunchRoute.home,
          listOf(PickerOption(AppSettingsLaunchRoute.home, "Home"), PickerOption(AppSettingsLaunchRoute.inbox, "Inbox")),
          { set(AppSettings(launchRoute = it)) },
        )
      }
      val usagePinned by model.usagePin.pinned.collectAsState()
      SettingsToggleRow(
        "Pin usage limits to the sidebar", usagePinned, { model.usagePin.set(it) },
        description = "Keep each account's current session limit, with its pace, above the sidebar's bottom row.",
      )
    }
    SettingsGroup(title = "Quitting") {
      SettingsRow("With agents running", description = "Whether quitting stops them or leaves them running for next time.") {
        MenuChip(
          "With agents running", settings.quitWithAgentsRunning ?: AppSettingsQuitWithAgentsRunning.ask,
          listOf(
            PickerOption(AppSettingsQuitWithAgentsRunning.ask, "Ask"),
            PickerOption(AppSettingsQuitWithAgentsRunning.keep, "Keep them running"),
            PickerOption(AppSettingsQuitWithAgentsRunning.stop, "Stop them"),
          ),
          { set(AppSettings(quitWithAgentsRunning = it)) },
        )
      }
    }
    SettingsGroup(title = "Updates", footer = "Argus ${DesktopConfig.version} (${DesktopConfig.build}), ${DesktopConfig.channel} channel.") {
      SettingsRow("Status") {
        when (val state = update) {
          Updater.State.Off -> Text("Updated by your package manager", color = ArgusTheme.colors.textSecondary, style = argusFont(13))
          is Updater.State.Available -> Btn("Install ${state.feed.version}", small = true, hugs = true) { model.updater.install() }
          is Updater.State.Downloading -> Text("Downloading ${state.feed.version}", color = ArgusTheme.colors.textSecondary, style = argusFont(13))
          is Updater.State.Failed -> Text(state.message, color = ArgusTheme.colors.error, style = argusFont(13))
          Updater.State.UpToDate -> Btn("Check for Updates", tone = ButtonTone.Ghost, small = true, hugs = true) { scope.launch { model.updater.check() } }
        }
      }
      SettingsRow("Agent updates", description = "Newer versions of the agent CLIs, like Claude Code and Codex.") {
        MenuChip(
          "Agent updates", settings.runnerUpdateMode ?: RunnerUpdateMode.check,
          listOf(
            PickerOption(RunnerUpdateMode.check, "Check for updates"),
            PickerOption(RunnerUpdateMode.auto, "Install automatically"),
            PickerOption(RunnerUpdateMode.off, "Off"),
          ),
          { set(AppSettings(runnerUpdateMode = it)) },
        )
      }
    }
    SettingsGroup(title = "Privacy", footer = "Anonymous usage data never includes prompts, code, names or paths.") {
      SettingsToggleRow(
        "Share usage data", settings.telemetryMode != AppSettingsTelemetryMode.presence,
        { set(AppSettings(telemetryMode = if (it) AppSettingsTelemetryMode.full else AppSettingsTelemetryMode.presence)) },
      )
    }
  }
}

@Composable
private fun AgentsPage(model: DesktopModel) {
  val (settings, set) = withSettings(model) ?: return
  SettingsPage {
    SettingsGroup(title = "New agents") {
      SettingsRow("Default permission mode", description = "The mode new agents begin in.") {
        MenuChip(
          "Default permission mode", settings.defaultPermissionMode ?: AppSettingsDefaultPermissionMode.auto,
          listOf("ask" to "Ask", "auto" to "Auto", "plan" to "Plan", "review" to "Review", "trusted" to "Trusted")
            .map { (raw, label) -> PickerOption(AppSettingsDefaultPermissionMode(raw), label) },
          { set(AppSettings(defaultPermissionMode = it)) },
        )
      }
      SettingsRow("Start in", description = "Where an agent started from a project's home works. A project's settings can override it.") {
        MenuChip(
          "Start in", settings.newAgentWorkspace ?: NewAgentWorkspace.current,
          listOf(PickerOption(NewAgentWorkspace.current, "Current checkout"), PickerOption(NewAgentWorkspace.worktree, StartWorkspace.WORKTREE_LABEL)),
          { set(AppSettings(newAgentWorkspace = it)) },
        )
      }
      SettingsToggleRow("Suggest follow-ups", settings.followUpSuggestions != false, { set(AppSettings(followUpSuggestions = it)) })
      SettingsToggleRow("Stream replies as they're written", settings.streamAgentReplies != false, { set(AppSettings(streamAgentReplies = it)) })
    }
    SettingsGroup(title = "Chats") {
      SettingsToggleRow("Save chat history", settings.saveChatHistory != false, { set(AppSettings(saveChatHistory = it)) })
      SettingsToggleRow(
        "Import Claude Code chats", settings.importCliChats == true, { set(AppSettings(importCliChats = it)) },
        description = "Chats you had in a terminal show beside the ones started in Argus.",
      )
    }
    SettingsGroup(title = "MCP Apps") {
      SettingsToggleRow(
        "Show apps from MCP tools", settings.mcpApps != false, { set(AppSettings(mcpApps = it)) },
        description = "Some MCP tools ship an app, such as a diagram or a chart. It shows under the tool's call in the chat, display only.",
      )
    }
  }
}

@Composable
private fun AutomationsPage(model: DesktopModel) {
  val (settings, set) = withSettings(model) ?: return
  // The switches above the shared page's own scrolling column.
  Column(Modifier.fillMaxSize()) {
    Box(Modifier.height(190.dp)) {
      SettingsPage {
        SettingsGroup(title = "On this computer") {
          SettingsToggleRow("Automations", settings.automationsEnabled != false, { set(AppSettings(automationsEnabled = it)) })
          SettingsToggleRow("Teammates", settings.teammatesEnabled != false, { set(AppSettings(teammatesEnabled = it)) })
        }
      }
    }
    Box(Modifier.weight(1f)) { AutomationsSettingsPage() }
  }
}

@Composable
private fun NotificationsPage(model: DesktopModel) {
  val (settings, set) = withSettings(model) ?: return
  SettingsPage {
    SettingsGroup(title = "Notify me when") {
      SettingsToggleRow("An agent needs you", settings.notifyNeedsYou != false, { set(AppSettings(notifyNeedsYou = it)) })
      SettingsToggleRow("An agent finishes", settings.notifyFinished != false, { set(AppSettings(notifyFinished = it)) })
      SettingsToggleRow("A teammate messages you", settings.notifyTeammateMessages != false, { set(AppSettings(notifyTeammateMessages = it)) })
    }
  }
}

@Composable
private fun RemotePage(model: DesktopModel) {
  val (settings, set) = withSettings(model) ?: return
  SettingsPage {
    SettingsGroup(
      title = "Remote access",
      footer = "Lets your phone reach this computer. Pairing a new phone by QR code comes to Windows and Linux soon.",
    ) {
      SettingsToggleRow("Allow remote access", settings.remoteEnabled == true, { set(AppSettings(remoteEnabled = it)) })
      SettingsToggleRow("Keep this computer awake while agents work", settings.remoteKeepAwake == true, { set(AppSettings(remoteKeepAwake = it)) })
      SettingsToggleRow("Serve the web app on the local network", settings.remoteLanWebClient == true, { set(AppSettings(remoteLanWebClient = it)) })
    }
  }
}

@Composable
private fun KeyboardPage() {
  SettingsPage {
    SettingsGroup(title = "Shortcuts") {
      for (shortcut in DesktopShortcut.entries) SettingsValueRow(shortcut.title, value = shortcut.hint)
    }
  }
}
