package dev.houwert.argus.app.screens.automations

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.RowScope
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.stores.promote
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.ui.automations.ConfirmDialog
import dev.houwert.argus.ui.components.ArgusSwitch
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateAvatar
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.launch
import androidx.compose.material3.Icon as MaterialIcon

/** The teammate an automation is a duty of; null for a standalone one or before teammates load. */
@Composable
fun rememberOwner(automation: RemoteAutomation?): Teammate? {
  val store = LocalAppStore.current.teammates
  val summaries by store.teammates.collectAsState()
  LaunchedEffect(Unit) { if (!store.loaded.value) store.refresh() }
  val id = automation?.teammateId ?: return null
  return summaries.firstOrNull { it.teammate.id == id }?.teammate
}

/**
 * The Overview's toolbar: the enable switch and Run Now, then More. [showsOwner] puts the owning
 * teammate in the bar (the desktop); otherwise it opens from More (the phone).
 */
@Composable
fun RowScope.AutomationToolbarActions(automation: RemoteAutomation, access: HostAccess, showsOwner: Boolean = false) {
  if (!access.hasControl) return
  val store = LocalAppStore.current.automations
  val router = LocalRouter.current
  val scope = rememberCoroutineScope()
  val triggering by store.triggering.collectAsState()
  val owner = rememberOwner(automation)
  ArgusSwitch(automation.enabled, { on -> scope.launch { store.setEnabled(automation.id, on) } }, enabled = access.ready)
  val starting = automation.id in triggering
  Btn(
    if (starting) "Starting" else "Run Now", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icon.play, busy = starting,
    enabled = !starting && access.ready,
  ) { scope.launch { store.runNow(automation.id) } }
  if (showsOwner && owner != null) {
    IconButton({ router.push(Route.TeammateDuties(owner.id, owner.name)) }) { TeammateAvatar(owner.name, owner.color, owner.avatar, size = 24.dp) }
  }
  AutomationMoreMenu(automation, owner.takeUnless { showsOwner }, access.ready)
}

/** Duplicate, Move to teammate and Delete; the owning teammate too where the bar has no room for it. */
@Composable
private fun AutomationMoreMenu(automation: RemoteAutomation, owner: Teammate?, enabled: Boolean) {
  val app = LocalAppStore.current
  val store = app.automations
  val router = LocalRouter.current
  val scope = rememberCoroutineScope()
  val summaries by app.teammates.teammates.collectAsState()
  var open by remember { mutableStateOf(false) }
  var confirmingDelete by remember { mutableStateOf(false) }
  val close = { open = false }
  Box {
    IconButton({ open = true }) { MaterialIcon(Icon.ellipsis, "More") }
    DropdownMenu(open, close, containerColor = ArgusTheme.colors.surface) {
      if (owner != null) MenuItem(owner.name, Icon.person, enabled, close) { router.push(Route.TeammateDuties(owner.id, owner.name)) }
      MenuItem("Duplicate", Icon.copy, enabled, close) {
        // Opens the paused copy, ready to be adapted for another project.
        scope.launch { store.duplicate(automation.id)?.let { copy -> router.push(Route.Automation(copy, store.detailById.value[copy]?.name ?: automation.name)) } }
      }
      if (automation.teammateId == null) {
        HorizontalDivider()
        MenuItem("Move to New Teammate", Icon.plus, enabled, close) { scope.launch { move(app, automation.id, null) } }
        for (summary in summaries) {
          MenuItem("Move to ${summary.teammate.name}", Icon.person, enabled, close) { scope.launch { move(app, automation.id, summary.teammate.id) } }
        }
      }
      HorizontalDivider()
      MenuItem("Delete", Icon.trash, enabled, close, danger = true) { confirmingDelete = true }
    }
  }
  if (confirmingDelete) {
    ConfirmDialog(
      "Delete this automation?", "Its past runs and reports stay on the computer.", "Delete",
      onConfirm = {
        confirmingDelete = false
        scope.launch { if (store.delete(automation.id)) router.pop() }
      },
      onDismiss = { confirmingDelete = false },
    )
  }
}

@Composable
private fun MenuItem(label: String, icon: ImageVector, enabled: Boolean, close: () -> Unit, danger: Boolean = false, action: () -> Unit) {
  val theme = ArgusTheme.colors
  DropdownMenuItem(
    text = { Text(label, color = if (danger) theme.error else theme.text) },
    leadingIcon = { MaterialIcon(icon, null, tint = if (danger) theme.error else theme.textSecondary) },
    enabled = enabled,
    onClick = {
      close()
      action()
    },
  )
}

/** "New teammate" names one after the automation; an existing one takes it as a duty. */
private suspend fun move(app: AppStore, automationId: String, teammateId: String?) {
  if (app.teammates.promote(automationId, teammateId) != null) app.automations.refresh()
}
