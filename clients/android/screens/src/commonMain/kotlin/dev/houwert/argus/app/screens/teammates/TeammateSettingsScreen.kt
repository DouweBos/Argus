package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Row
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.core.teammates.TeammateSettings
import dev.houwert.argus.core.teammates.symbol
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.teammates.TeammateSettingsHeader
import dev.houwert.argus.ui.teammates.TeammateSettingsRows
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * A teammate's settings: who it is and whether it's on, then one row per page (profile, soul,
 * projects, autonomy, duties, memory) with what each holds. Deleting asks whether its duties stay.
 */
@Composable
fun TeammateSettingsScreen(id: String, label: String) {
  val app = LocalAppStore.current
  val store = app.teammates
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val detailById by store.detailById.collectAsState()
  val projects by app.host.projects.collectAsState()
  val error by store.error.collectAsState()
  val detail = detailById[id]
  var confirmingDelete by remember { mutableStateOf(false) }

  LiveRefresh(enabled = access.ready) { store.loadDetail(id) }

  AppScreen("Settings") {
    SettingsPage {
      error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
      if (detail == null) {
        Loading("Reading ${label.ifBlank { "the teammate" }}")
      } else {
        val t = detail.teammate
        TeammateSettingsHeader(
          t.name, t.handle, t.tagline, t.color, t.avatar.symbol, t.enabled, access.hasControl,
          onEnabledChange = { enabled -> scope.launch { store.setEnabled(id, enabled) } },
          switchEnabled = access.ready,
        )
        val names = projects.associate { it.repoRoot to it.name }
        TeammateSettingsRows(
          summary = { TeammateSettings.summary(it, detail, names) },
          canOpen = { true },
        ) { page -> router.push(pageRoute(id, t.name, page)) }
        if (access.hasControl) Btn("Delete teammate", tone = ButtonTone.Danger, small = true) { confirmingDelete = true }
      }
    }
  }

  if (confirmingDelete) {
    DeleteDialog(
      name = detail?.teammate?.name ?: label,
      dutyCount = detail?.duties?.size ?: 0,
      onDelete = { keepDuties ->
        confirmingDelete = false
        scope.launch {
          // Its settings and the conversation beneath them are gone with it.
          if (store.delete(id, keepDuties)) router.popToRoot()
        }
      },
      onDismiss = { confirmingDelete = false },
    )
  }
}

private fun pageRoute(id: String, name: String, page: TeammatePage): Route = when (page) {
  TeammatePage.Duties -> Route.TeammateDuties(id, name)
  TeammatePage.Memory -> Route.TeammateMemory(id, name)
  is TeammatePage.Chat -> Route.Teammate(id, name, page.threadId, page.messageId)
  else -> Route.TeammateSection(id, name, page.segment.orEmpty())
}

/** Its duties can outlive it as standalone, paused automations, or go with it. */
@Composable
private fun DeleteDialog(name: String, dutyCount: Int, onDelete: (keepDuties: Boolean) -> Unit, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  val duties = if (dutyCount == 1) "its duty" else "its $dutyCount duties"
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text("Delete $name?") },
    text = {
      Text(
        if (dutyCount == 0) "Its conversations and memory go with it."
        else "Its conversations and memory go with it. Keep $duties as paused automations, or delete them too?",
      )
    },
    confirmButton = {
      Row {
        if (dutyCount > 0) TextButton({ onDelete(true) }) { Text("Keep duties") }
        TextButton({ onDelete(false) }) { Text(if (dutyCount > 0) "Delete all" else "Delete", color = theme.error) }
      }
    },
    dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
    containerColor = theme.surface,
    titleContentColor = theme.text,
    textContentColor = theme.textSecondary,
  )
}
