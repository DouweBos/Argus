package dev.houwert.argus.desktop.automations

import androidx.compose.foundation.background
import androidx.compose.runtime.CompositionLocalProvider
import dev.houwert.argus.ui.components.LocalSettingsOnCanvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.screens.automations.AutomationMemoryBody
import dev.houwert.argus.app.screens.automations.AutomationOverviewBody
import dev.houwert.argus.app.screens.automations.AutomationSectionBody
import dev.houwert.argus.app.screens.automations.AutomationToolbarActions
import dev.houwert.argus.app.screens.automations.rememberAutomationDraft
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.desktop.shell.CenterView
import dev.houwert.argus.desktop.shell.DesktopSlots
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.Screen
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.TopBarScreen
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** `/automations/:id[/:section]` as on the Mac: the page list beside the page, both on the window canvas. A run stays the shared screen's. */
fun DesktopSlots.registerAutomations() {
  register(
    CenterView("automation", handles = { (it is ArgusRoute.Automation && it.runId == null) || it is ArgusRoute.AutomationSettings }) { scope ->
      val (id, page) = when (val route = scope.route) {
        is ArgusRoute.Automation -> route.id to null
        is ArgusRoute.AutomationSettings -> route.id to route.section
        else -> return@CenterView
      }
      // One draft per automation, kept while moving between its pages.
      key(id) { AutomationDetail(scope.context, id, page) }
    },
  )
}

@Composable
private fun AutomationDetail(context: ShellContext, id: String, page: AutomationSection?) {
  val store = LocalAppStore.current.automations
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val automations by store.automations.collectAsState()
  val error by store.error.collectAsState()
  val edit = rememberAutomationDraft(id)
  val automation = automations.firstOrNull { it.id == id }
  val canSave = access.hasControl && edit.canSave(access.ready)
  val save = { if (canSave) scope.launch { edit.save(store, id) } }
  val focus = remember { FocusRequester() }
  LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }

  Box(
    Modifier.fillMaxSize().focusRequester(focus).focusable().onPreviewKeyEvent { event ->
      // Ctrl+S (⌘S on a Mac dev build) saves every page's changes.
      if (isSave(event)) save()
      isSave(event)
    },
  ) {
    TopBarScreen(
      page?.let(AutomationSections::title) ?: "",
      actions = {
        if (access.hasControl && edit.hasChanges) {
          Btn(if (edit.saving) "Saving" else "Save Changes", small = true, hugs = true, busy = edit.saving, enabled = canSave) { save() }
        }
        automation?.let { AutomationToolbarActions(it, access, showsOwner = true) }
      },
    ) {
      Row(Modifier.fillMaxSize().background(ArgusTheme.colors.bg)) {
        AutomationPageList(id, page, edit, context::navigate, Modifier.width(240.dp).fillMaxHeight())
        Box(Modifier.width(1.dp).fillMaxHeight().background(ArgusTheme.colors.borderSubtle))
        Box(Modifier.weight(1f).fillMaxHeight()) {
          CompositionLocalProvider(LocalSettingsOnCanvas provides true) {
            when (page) {
              null -> AutomationOverviewBody(
                id, access,
                onUsed = { action, linked -> DesktopTelemetry.capture(DesktopTelemetryEvent.AutomationOverviewUsed(action.wire, linked?.rawValue)) },
                openPage = { context.navigate(ArgusRoute.AutomationSettings(id, it)) },
                openRun = { context.navigate(ArgusRoute.Automation(id, it.id)) },
              )
              AutomationSection.Memory -> Screen { AutomationMemoryBody(id) }
              else -> SettingsPage {
                error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
                AutomationSectionBody(id, page, edit, access, automation?.name.orEmpty())
              }
            }
          }
        }
      }
    }
  }
}

private fun isSave(event: KeyEvent) =
  event.type == KeyEventType.KeyDown && event.key == Key.S && (event.isCtrlPressed || event.isMetaPressed)
