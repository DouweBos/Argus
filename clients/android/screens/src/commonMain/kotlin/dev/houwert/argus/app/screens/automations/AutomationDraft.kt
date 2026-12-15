package dev.houwert.argus.app.screens.automations

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.withFollowsFrom
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.stores.AutomationsStore
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.ui.automations.AutomationFieldsContext
import dev.houwert.argus.ui.automations.AutomationSectionContent
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText

/**
 * An edit of a whole automation, shared by the settings pages that show it: on the desktop one
 * draft spans every page, so each page's row knows it changed and Save sends them all.
 */
@Stable
class AutomationDraft {
  var saved by mutableStateOf<RemoteAutomationDetail?>(null)
    private set
  var draft by mutableStateOf<RemoteAutomationDetail?>(null)
  var saving by mutableStateOf(false)
    private set

  /** A newer copy from the computer replaces the draft only while nothing was edited. */
  fun load(detail: RemoteAutomationDetail) {
    val untouched = draft == saved
    saved = detail
    if (untouched) draft = detail
  }

  val hasChanges: Boolean get() = AutomationSection.entries.any(::changed)

  /** A follow change saves on the host at once; fold it into both copies so unsaved edits stay. */
  fun followsChanged(result: RemoteAutomationDetail) {
    saved = saved?.withFollowsFrom(result)
    draft = draft?.withFollowsFrom(result)
  }

  fun changed(section: AutomationSection): Boolean = AutomationSections.changed(section, saved, draft)

  fun invalid(section: AutomationSection): Boolean = draft?.let { AutomationSections.invalid(section, it) } == true

  /** Save Changes shows only with changes, and is disabled while any page can't be saved. */
  fun canSave(ready: Boolean): Boolean = hasChanges && AutomationSection.entries.none(::invalid) && !saving && ready

  suspend fun save(store: AutomationsStore, id: String): Boolean {
    val edit = draft ?: return false
    saving = true
    val ok = store.save(id, edit) != null
    saving = false
    if (ok) saved = edit
    return ok
  }
}

@Composable
fun rememberAutomationDraft(id: String): AutomationDraft {
  val store = LocalAppStore.current.automations
  val draft = remember(id) { AutomationDraft() }
  LaunchedEffect(id) { store.loadDetail(id)?.let(draft::load) }
  return draft
}

/** One settings page's fields over [edit], loading what that page picks from. */
@Composable
fun AutomationSectionBody(id: String, page: AutomationSection, edit: AutomationDraft, access: HostAccess, label: String = "") {
  val app = LocalAppStore.current
  val store = app.automations
  val error by store.error.collectAsState()
  val sources by store.sources.collectAsState()
  val runners by store.runners.collectAsState()
  val projects by app.host.projects.collectAsState()
  val hostAccounts by app.host.claudeAccounts.collectAsState()
  val activeAccountId by app.host.activeClaudeAccountId.collectAsState()
  var fetched by remember { mutableStateOf<Pair<List<RemoteClaudeAccount>, String?>?>(null) }

  LaunchedEffect(page) {
    if (page == AutomationSection.Scope) store.loadSources()
    if (page == AutomationSection.Behaviour) {
      store.loadRunners()
      // The account pin needs the list; the host only pushes it once something asked.
      if (app.host.claudeAccounts.value == null) fetched = claudeAccounts(app.host)
    }
  }

  val following = rememberFollowingContext(id.takeIf { page == AutomationSection.Schedule }, access.hasControl) { result ->
    edit.followsChanged(result)
  }
  val current = edit.draft
  when {
    current == null -> Loading("Reading ${label.ifBlank { "the automation" }}")
    !access.hasControl -> MutedText("This device can read automations but not change them.")
    else -> AutomationSectionContent(
      page, current, { edit.draft = it },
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
