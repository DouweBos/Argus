package dev.houwert.argus.app.screens.automations

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.hasValidTrigger
import dev.houwert.argus.core.automations.withFollowsFrom
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationMemory
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.ui.automations.AutomationFieldsContext
import dev.houwert.argus.ui.automations.AutomationSectionContent
import dev.houwert.argus.ui.automations.MemoriesSection
import dev.houwert.argus.ui.automations.MemoryEditorSheet
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.Screen
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * One settings page of an automation, editing a draft of the whole automation but showing only
 * its [section]. Save in the bar sends it and goes back to the overview; leaving drops the edit.
 */
@Composable
fun AutomationSectionScreen(id: String, label: String, section: String) {
  val page = AutomationSection.fromRaw(section) ?: return
  if (page == AutomationSection.Memory) {
    AutomationMemoryScreen(id)
    return
  }
  val app = LocalAppStore.current
  val store = app.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val error by store.error.collectAsState()
  val sources by store.sources.collectAsState()
  val runners by store.runners.collectAsState()
  val projects by app.host.projects.collectAsState()
  val hostAccounts by app.host.claudeAccounts.collectAsState()
  val activeAccountId by app.host.activeClaudeAccountId.collectAsState()
  var saved by remember { mutableStateOf<RemoteAutomationDetail?>(null) }
  var draft by remember { mutableStateOf<RemoteAutomationDetail?>(null) }
  var saving by remember { mutableStateOf(false) }
  var fetched by remember { mutableStateOf<Pair<List<RemoteClaudeAccount>, String?>?>(null) }

  LaunchedEffect(id) {
    store.loadDetail(id)?.let {
      saved = it
      draft = it
    }
    if (page == AutomationSection.Sources) store.loadSources()
    if (page == AutomationSection.Model) {
      store.loadRunners()
      // The account pin needs the list; the host only pushes it once something asked.
      if (app.host.claudeAccounts.value == null) fetched = claudeAccounts(app.host)
    }
  }

  val following = rememberFollowingContext(id.takeIf { page == AutomationSection.Trigger }, access.hasControl) { result ->
    saved = saved?.withFollowsFrom(result)
    draft = draft?.withFollowsFrom(result)
  }
  val current = draft
  val canSave = current != null && current != saved && !saving && access.ready && isValid(page, current)

  AutomationsScaffold(
    AutomationSections.title(page),
    actions = {
      if (access.hasControl) {
        BarTextAction(if (saving) "Saving" else "Save", enabled = canSave) {
          val edit = current ?: return@BarTextAction
          saving = true
          scope.launch {
            val ok = store.save(id, edit) != null
            saving = false
            if (ok) router.pop()
          }
        }
      }
    },
  ) {
    SettingsPage {
      error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
      when {
        current == null -> Loading("Reading ${label.ifBlank { "the automation" }}")
        !access.hasControl -> MutedText("This device can read automations but not change them.")
        else -> AutomationSectionContent(
          page, current, { draft = it },
          AutomationFieldsContext(
            sources = sources, runners = runners, projects = projects,
            accounts = hostAccounts ?: fetched?.first.orEmpty(),
            activeAccountId = if (hostAccounts != null) activeAccountId else fetched?.second,
            hasControl = true, rotateWebhook = { store.rotateWebhook(id) },
            following = following,
          ),
          reviseError = error,
          revise = { instruction -> store.revisePlaybook(current.playbook, instruction, current.name.ifBlank { null }) },
        )
      }
    }
  }
}

/** What a page must hold before it can be saved. */
private fun isValid(section: AutomationSection, draft: RemoteAutomationDetail): Boolean = when (section) {
  AutomationSection.General -> draft.name.isNotBlank()
  AutomationSection.Playbook -> draft.playbook.isNotBlank()
  AutomationSection.Trigger -> draft.hasValidTrigger
  else -> true
}

/** What its runs carried forward: read anywhere, edited with control. Each memory saves on its own. */
@Composable
private fun AutomationMemoryScreen(id: String) {
  val store = LocalAppStore.current.automations
  val access = rememberHostAccess()
  val memoriesById by store.memoriesById.collectAsState()
  val error by store.error.collectAsState()
  var sheet by remember { mutableStateOf(false) }
  var openMemory by remember { mutableStateOf<RemoteAutomationMemory?>(null) }

  LiveRefresh(enabled = access.ready) { store.loadMemories(id) }

  AutomationsScaffold(AutomationSections.title(AutomationSection.Memory)) {
    Screen {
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
