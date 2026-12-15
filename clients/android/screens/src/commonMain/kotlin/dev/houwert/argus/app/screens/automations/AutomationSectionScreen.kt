package dev.houwert.argus.app.screens.automations

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationMemory
import dev.houwert.argus.ui.automations.MemoriesSection
import dev.houwert.argus.ui.automations.MemoryEditorSheet
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.Screen
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * One settings page of an automation, editing a draft of the whole automation but showing only
 * [section]'s part. Save shows in the bar once something changed; it sends the edit and goes back
 * to the Overview. Leaving drops the edit.
 */
@Composable
fun AutomationSectionScreen(id: String, label: String, section: String) {
  val page = AutomationSection.fromSegment(section) ?: return
  if (page == AutomationSection.Memory) {
    AutomationsScaffold(AutomationSections.title(page)) { Screen { AutomationMemoryBody(id) } }
    return
  }
  val store = LocalAppStore.current.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val error by store.error.collectAsState()
  val edit = rememberAutomationDraft(id)

  AutomationsScaffold(
    AutomationSections.title(page),
    actions = {
      if (access.hasControl && edit.hasChanges) {
        BarTextAction(if (edit.saving) "Saving" else "Save", enabled = edit.canSave(access.ready)) {
          scope.launch { if (edit.save(store, id)) router.pop() }
        }
      }
    },
  ) {
    SettingsPage {
      error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
      AutomationSectionBody(id, page, edit, access, label)
    }
  }
}

/** What its runs carried forward: read anywhere, edited with control. Each memory saves on its own. */
@Composable
fun AutomationMemoryBody(id: String) {
  val store = LocalAppStore.current.automations
  val access = rememberHostAccess()
  val memoriesById by store.memoriesById.collectAsState()
  val error by store.error.collectAsState()
  var sheet by remember { mutableStateOf(false) }
  var openMemory by remember { mutableStateOf<RemoteAutomationMemory?>(null) }

  LiveRefresh(enabled = access.ready) { store.loadMemories(id) }

  error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
  val items = memoriesById[id]
  if (items == null) {
    Loading("Reading memories")
  } else {
    MemoriesSection(
      items, access.hasControl,
      emptyMessage = "Nothing yet. Runs save what they learn here so the next one doesn't start from scratch.",
      showsHeader = items.isNotEmpty(),
    ) { memory ->
      openMemory = memory
      sheet = true
    }
  }

  if (sheet) {
    MemoryEditorSheet(
      openMemory, access.hasControl, error,
      save = { draft, previous -> store.saveMemory(id, draft, previous) },
      delete = { name -> store.deleteMemory(id, name) },
      onDismiss = { sheet = false },
    )
  }
}
