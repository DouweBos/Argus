package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.BarTextAction
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.core.stores.TeammatesStore
import dev.houwert.argus.core.stores.reviseSoul
import dev.houwert.argus.core.teammates.ProjectAutonomy
import dev.houwert.argus.core.teammates.TeammateSettings
import dev.houwert.argus.core.teammates.symbol
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.AutonomyLevel
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.kit.protocol.generated.UpdateTeammateInput
import dev.houwert.argus.kit.protocol.generated.UpdateTeammateInputScope
import dev.houwert.argus.ui.automations.AutomationFieldsText
import dev.houwert.argus.ui.automations.ReportMarkdown
import dev.houwert.argus.ui.automations.ReviseTextCopy
import dev.houwert.argus.ui.automations.ReviseTextSheet
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateAutonomyContent
import dev.houwert.argus.ui.teammates.TeammateAvatar
import dev.houwert.argus.ui.teammates.TeammateColorPicker
import dev.houwert.argus.ui.teammates.TeammateProjectsGroup
import dev.houwert.argus.ui.teammates.TeammateSymbolPicker
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** What the settings pages edit, read fresh from the teammate each time a page opens. */
private data class TeammateDraft(
  val name: String,
  val handle: String,
  val tagline: String,
  val color: TeammateColor,
  val symbol: TeammateSymbol?,
  val autonomy: Autonomy?,
  val repoRoots: List<String>,
  val projectAutonomy: Map<String, Autonomy>,
  val guardrails: RemoteAutomationGuardrails,
  val soul: String,
) {
  companion object {
    fun of(detail: MethodsTypes.TeammatesGetResult): TeammateDraft {
      val t = detail.teammate
      return TeammateDraft(
        t.name, t.handle, t.tagline, t.color, t.avatar.symbol, Autonomy.fromRaw(t.autonomy?.rawValue),
        t.scope.repoRoots, ProjectAutonomy.of(t), TeammateSettings.editable(t.guardrails), detail.soul,
      )
    }
  }
}

/**
 * One of a teammate's settings pages: profile, soul, projects or autonomy. Save in the bar sends
 * the edit and goes back to the settings list. Without control it only reads.
 */
@Composable
fun TeammateSectionScreen(id: String, label: String, page: String) {
  val section = TeammatePage.settings.firstOrNull { it.segment == page } ?: return
  when (section) {
    TeammatePage.Duties -> return TeammateDutiesScreen(id, label)
    TeammatePage.Memory -> return TeammateMemoryScreen(id, label)
    else -> Unit
  }
  val store = LocalAppStore.current.teammates
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val error by store.error.collectAsState()
  var saved by remember { mutableStateOf<TeammateDraft?>(null) }
  var draft by remember { mutableStateOf<TeammateDraft?>(null) }
  var saving by remember { mutableStateOf(false) }

  LaunchedEffect(id) {
    store.loadDetail(id)?.let { TeammateDraft.of(it) }?.let {
      saved = it
      draft = it
    }
  }

  val current = draft
  val canSave = current != null && current != saved && current.name.isNotBlank() && current.handle.isNotBlank() && !saving && access.ready

  AppScreen(
    TeammateSettings.title(section),
    actions = {
      if (access.hasControl) {
        BarTextAction(if (saving) "Saving" else "Save", enabled = canSave) {
          val edit = current ?: return@BarTextAction
          saving = true
          scope.launch {
            val ok = save(store, id, saved, edit)
            saving = false
            if (ok) router.pop()
          }
        }
      }
    },
  ) {
    SettingsPage {
      error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
      if (current == null) {
        Loading("Reading ${label.ifBlank { "the teammate" }}")
      } else {
        val edit: (TeammateDraft) -> Unit = { draft = it }
        when (section) {
          TeammatePage.Profile -> if (access.hasControl) ProfilePage(current, edit) else ReadOnlyProfile(current)
          TeammatePage.Soul -> SoulPage(current, access.hasControl, error, { store.reviseSoul(current.name, current.soul, it) }, edit)
          TeammatePage.Projects -> {
            val projects by LocalAppStore.current.host.projects.collectAsState()
            TeammateProjectsGroup(
              AutomationFieldsText.projectOptions(projects, current.repoRoots), current.repoRoots, { edit(current.copy(repoRoots = it)) },
              current.projectAutonomy, current.autonomy, { edit(current.copy(projectAutonomy = it)) }, editable = access.hasControl,
            )
          }
          TeammatePage.Autonomy -> TeammateAutonomyContent(
            current.autonomy, { edit(current.copy(autonomy = it)) },
            current.guardrails, { edit(current.copy(guardrails = it)) }, editable = access.hasControl,
          )
          else -> Unit
        }
        if (!access.hasControl) MutedText("This device can read a teammate's settings but not change them.")
      }
    }
  }
}

@Composable
private fun ProfilePage(draft: TeammateDraft, onChange: (TeammateDraft) -> Unit) {
  SettingsGroup(title = "Identity") {
    SettingsItem {
      Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        TeammateAvatar(draft.name, draft.color, teammateAvatar(draft.symbol), size = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          ThemedTextField(draft.name, { onChange(draft.copy(name = it)) }, "Name", input = TextInput.Name)
          ThemedTextField(draft.handle, { onChange(draft.copy(handle = it)) }, "handle", mono = true, input = TextInput.Code)
        }
      }
    }
    SettingsItem { ThemedTextField(draft.tagline, { onChange(draft.copy(tagline = it)) }, "What it does, in a line") }
  }
  SettingsGroup(title = "Colour") { SettingsItem { TeammateColorPicker(draft.color, { onChange(draft.copy(color = it)) }) } }
  SettingsGroup(title = "Symbol") {
    SettingsItem { TeammateSymbolPicker(draft.name, draft.color, draft.symbol, { onChange(draft.copy(symbol = it)) }) }
  }
}

@Composable
private fun ReadOnlyProfile(draft: TeammateDraft) {
  SettingsGroup {
    SettingsItem {
      Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        TeammateAvatar(draft.name, draft.color, teammateAvatar(draft.symbol), size = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          MutedText(draft.name)
          MutedText("@${draft.handle}")
          if (draft.tagline.isNotBlank()) MutedText(draft.tagline)
        }
      }
    }
  }
}

@Composable
private fun SoulPage(
  draft: TeammateDraft,
  hasControl: Boolean,
  reviseError: String?,
  revise: suspend (instruction: String) -> String?,
  onChange: (TeammateDraft) -> Unit,
) {
  var revising by rememberSaveable { mutableStateOf(false) }
  SettingsGroup(title = "Soul", footer = "Its persona and standing instructions, in Markdown. Every duty and conversation reads it.") {
    SettingsItem {
      if (hasControl) {
        ThemedTextField(draft.soul, { onChange(draft.copy(soul = it)) }, "Markdown", multiline = true, lines = 10..40, mono = true)
      } else {
        ReportMarkdown(draft.soul.ifBlank { "No soul written yet." }, baseSize = 14)
      }
    }
    if (hasControl) {
      SettingsItem {
        Btn("Rewrite with Claude", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icon.draft, enabled = draft.soul.isNotBlank()) {
          revising = true
        }
      }
    }
  }
  if (revising) {
    // The rewrite lands in the draft; nothing is saved until Save.
    ReviseTextSheet(ReviseTextCopy.soul, reviseError, revise, onApply = { onChange(draft.copy(soul = it)) }, onDismiss = { revising = false })
  }
}

/** The identity, scope and autonomy patch, then the soul when it changed. */
private suspend fun save(store: TeammatesStore, id: String, saved: TeammateDraft?, draft: TeammateDraft): Boolean {
  val patch = UpdateTeammateInput(
    name = draft.name.trim(), handle = draft.handle.trim(), tagline = draft.tagline.trim(), color = draft.color,
    avatar = teammateAvatar(draft.symbol),
    scope = UpdateTeammateInputScope(draft.repoRoots), autonomy = draft.autonomy?.let { AutonomyLevel(it.rawValue) },
    projectAutonomy = ProjectAutonomy.patch(saved?.projectAutonomy, saved?.repoRoots, draft.projectAutonomy, draft.repoRoots),
    guardrails = if (draft.guardrails != saved?.guardrails) TeammateSettings.wire(draft.guardrails) else null,
  )
  store.update(id, patch, clearAutonomy = draft.autonomy == null) ?: return false
  return draft.soul == saved?.soul || store.saveSoul(id, draft.soul)
}
