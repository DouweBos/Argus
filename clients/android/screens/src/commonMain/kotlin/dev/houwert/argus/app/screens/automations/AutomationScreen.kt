package dev.houwert.argus.app.screens.automations

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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
import dev.houwert.argus.app.screens.teammates.AutomationTeammateSection
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.isActive
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.stores.loadCalibrationOverGateway
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.automations.AutomationOverviewHeader
import dev.houwert.argus.ui.automations.AutomationRecentRuns
import dev.houwert.argus.ui.automations.AutomationSectionRows
import dev.houwert.argus.ui.automations.AutomationTrackRecord
import dev.houwert.argus.ui.automations.ConfirmDialog
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * One automation's overview: what it is and whether it's on, its track record, a row per
 * settings page with what it's set to, and its runs. Each row opens that page. Without control
 * the rows only show their values; Memory still opens to read.
 */
@Composable
fun AutomationScreen(id: String, label: String) {
  val app = LocalAppStore.current
  val store = app.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val automations by store.automations.collectAsState()
  val detailById by store.detailById.collectAsState()
  val memoriesById by store.memoriesById.collectAsState()
  val calibration by store.calibrationById.collectAsState()
  val sources by store.sources.collectAsState()
  val runners by store.runners.collectAsState()
  val projects by app.host.projects.collectAsState()
  val runs by store.runs.collectAsState()
  val error by store.error.collectAsState()
  val automation = automations.firstOrNull { it.id == id }
  val detail = detailById[id]
  var confirmingDelete by remember { mutableStateOf(false) }

  LiveRefresh(enabled = access.ready) {
    store.refresh()
    store.loadDetail(id)
    store.loadMemories(id)
    store.loadCalibrationOverGateway(id)
    if (store.sources.value.isEmpty()) store.loadSources()
    if (store.runners.value.isEmpty()) store.loadRunners()
  }

  AutomationsScaffold(
    automation?.name ?: label,
    actions = {
      if (access.hasControl) {
        MoreMenu(
          enabled = access.ready,
          duplicate = {
            scope.launch {
              // Opens the paused copy, ready to be adapted for another project.
              store.duplicate(id)?.let { copy -> router.push(Route.Automation(copy, store.detailById.value[copy]?.name ?: label)) }
            }
          },
          delete = { confirmingDelete = true },
        )
      }
    },
  ) {
    SettingsPage {
      error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
      if (automation == null) {
        Loading("Reading the automation")
      } else {
        Header(automation, access)
        AutomationTeammateSection(automation, access.hasControl, access.ready)
        AutomationTrackRecord(calibration[id])
        if (detail != null) {
          val names = projects.associate { it.repoRoot to it.name }
          AutomationSectionRows(
            AutomationSections.visible(detail),
            summary = { section ->
              AutomationSections.summary(section, detail, names, sources, runners, memoriesById[id]?.size)
            },
            canOpen = { access.hasControl || it == AutomationSection.Memory },
            onOpen = { section -> router.push(Route.AutomationSection(id, automation.name, section.rawValue)) },
          )
        }
        AutomationRecentRuns(runs.filter { it.automationId == id }, access.hasControl) { run ->
          router.push(Route.Run(run.id, automation.name))
        }
      }
    }
  }

  if (confirmingDelete) {
    ConfirmDialog(
      "Delete this automation?", "Its past runs and reports stay on the computer.", "Delete",
      onConfirm = {
        confirmingDelete = false
        scope.launch { if (store.delete(id)) router.pop() }
      },
      onDismiss = { confirmingDelete = false },
    )
  }
}

@Composable
private fun Header(automation: RemoteAutomation, access: HostAccess) {
  val store = LocalAppStore.current.automations
  val scope = rememberCoroutineScope()
  val runs by store.runs.collectAsState()
  val triggering by store.triggering.collectAsState()
  AutomationOverviewHeader(
    automation.name, automation.description, Labels.triggerLabel(automation),
    nextRun = if (automation.enabled) Labels.until(automation.nextRunAt) else null,
    enabled = automation.enabled, hasControl = access.hasControl,
    onEnabledChange = { enabled -> scope.launch { store.setEnabled(automation.id, enabled) } },
    switchEnabled = access.ready,
    actions = if (access.hasControl) {
      {
        val active = runs.firstOrNull { it.automationId == automation.id && it.isActive }
        if (active != null) {
          Btn("Cancel run", tone = ButtonTone.Danger, small = true, hugs = true) { scope.launch { store.cancelRun(active.id) } }
        } else {
          val starting = automation.id in triggering
          Btn(
            if (starting) "Starting" else "Run now", small = true, hugs = true, icon = Icon.play, busy = starting,
            enabled = !starting && access.ready,
          ) { scope.launch { store.runNow(automation.id) } }
        }
      }
    } else {
      null
    },
  )
}

/** Duplicate and Delete: the actions too rare for the bar of their own. */
@Composable
private fun MoreMenu(enabled: Boolean, duplicate: () -> Unit, delete: () -> Unit) {
  var open by remember { mutableStateOf(false) }
  Box {
    IconButton({ open = true }) { Icon(Icon.ellipsis, "More") }
    DropdownMenu(open, { open = false }, containerColor = ArgusTheme.colors.surface) {
      DropdownMenuItem(
        text = { Text("Duplicate") }, leadingIcon = { Icon(Icon.copy, null) }, enabled = enabled,
        onClick = {
          open = false
          duplicate()
        },
      )
      DropdownMenuItem(
        text = { Text("Delete", color = ArgusTheme.colors.error) }, leadingIcon = { Icon(Icon.trash, null, tint = ArgusTheme.colors.error) },
        enabled = enabled,
        onClick = {
          open = false
          delete()
        },
      )
    }
  }
}
