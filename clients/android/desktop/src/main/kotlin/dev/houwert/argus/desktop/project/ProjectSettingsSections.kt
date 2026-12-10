package dev.houwert.argus.desktop.project

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import dev.houwert.argus.core.projectconfig.ArgusConfigDraft
import dev.houwert.argus.core.projectconfig.ArgusConfigDraft.Item
import dev.houwert.argus.core.sessions.StartWorkspace
import dev.houwert.argus.kit.protocol.displayName
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon

/** The sheet's sections, down its side like the Mac's. */
enum class ProjectSection(val title: String, val icon: ImageVector) {
  Setup("Setup", Icon.setup),
  Run("Run", Icon.play),
  Workspace("Workspace", Icon.web),
  Workflow("Workflow", Icon.branch),
  Agents("Agents", Icon.agents),
  Worktrees("Worktrees", Icon.drive),
  Automations("Automations", Icon.automations),
  Personal("Personal", Icon.person),
}

@Composable
fun ProjectSectionContent(model: ProjectSettingsModel, section: ProjectSection) {
  val draft by model.draft.collectAsState()
  val accounts by model.claudeAccounts.collectAsState()
  fun edit(change: (ArgusConfigDraft) -> ArgusConfigDraft) = model.edit(change)
  fun items(rows: List<Item>, change: (List<Item>) -> ArgusConfigDraft, placeholder: String, add: String) = @Composable {
    RowsEditor(rows, { model.edit { _ -> change(it) } }, { Item() }, add, { it.id }) { row, update -> Field(row.value, placeholder) { update(row.copy(value = it)) } }
  }
  when (section) {
    ProjectSection.Setup -> {
      SettingsGroup(title = "Copy into each new worktree", footer = "Paths from the project, such as node_modules or .env.local.") {
        items(draft.copy, { draft.copy(copy = it) }, "node_modules", "Add Path")()
      }
      SettingsGroup(title = "Link into each new worktree") { items(draft.symlink, { draft.copy(symlink = it) }, ".env", "Add Path")() }
      SettingsGroup(title = "Setup commands", footer = "Run in order in a new worktree, before any agent starts.") {
        items(draft.commands, { draft.copy(commands = it) }, "pnpm install", "Add Command")()
      }
      SettingsGroup(title = "Teardown commands", footer = "Run when a session is deleted.") {
        items(draft.teardownCommands, { draft.copy(teardownCommands = it) }, "docker compose down", "Add Command")()
      }
    }
    ProjectSection.Run -> {
      SettingsGroup(title = "Run commands", footer = "Started from the runtime panel, each in a terminal of its own.") {
        RowsEditor(draft.run, { edit { d -> d.copy(run = it) } }, { ArgusConfigDraft.RunCommand() }, "Add Run Command", { it.id }) { row, update ->
          Field(row.title, "Dev server", mono = false, weight = 0.6f) { update(row.copy(title = it)) }
          Field(row.command, "pnpm dev") { update(row.copy(command = it)) }
          Field(row.cwd, "Folder", weight = 0.5f) { update(row.copy(cwd = it)) }
        }
      }
      SettingsToggleRow("One runtime at a time", draft.singleRuntime, { v -> edit { it.copy(singleRuntime = v) } }, description = "Starting a run command stops the others in this project.")
      SettingsGroup(title = "Terminals", footer = "Opened with every session.") {
        RowsEditor(draft.terminals, { edit { d -> d.copy(terminals = it) } }, { ArgusConfigDraft.Terminal() }, "Add Terminal", { it.id }) { row, update ->
          Field(row.name, "Name", mono = false) { update(row.copy(name = it)) }
          Field(row.dir, "Folder") { update(row.copy(dir = it)) }
        }
      }
    }
    ProjectSection.Workspace -> {
      SettingsGroup(title = "Icon", footer = "Shown next to the project's name. Empty uses the app icon or favicon Argus finds; or a PNG or ICO, an .appiconset or an Icon Composer .icon in the repo.") {
        SettingsRow("File", stacked = true) {
          ThemedTextField(draft.icon, { v -> edit { it.copy(icon = v) } }, "Found automatically", Modifier.fillMaxWidth(), mono = true, input = TextInput.Code)
        }
      }
      SettingsGroup(title = "Browser") {
        SettingsRow("Start page", stacked = true) {
          ThemedTextField(draft.browserUrl, { v -> edit { it.copy(browserUrl = v) } }, "http://localhost:5173", Modifier.fillMaxWidth(), mono = true, input = TextInput.Code)
        }
      }
      SettingsGroup(title = "Ports per worktree", footer = "Each worktree gets its own value, so dev servers in parallel sessions don't collide.") {
        RowsEditor(draft.workspaceEnv, { edit { d -> d.copy(workspaceEnv = it) } }, { ArgusConfigDraft.EnvVar() }, "Add Variable", { it.id }) { row, update ->
          Field(row.name, "PORT") { update(row.copy(name = it)) }
          Field(row.baseValue, "8081", weight = 0.6f) { update(row.copy(baseValue = it)) }
          Field(row.range, "Range", weight = 0.5f) { update(row.copy(range = it)) }
        }
      }
      SettingsGroup(title = "Related projects", footer = "Other repositories agents here may read.") {
        RowsEditor(draft.relatedProjects, { edit { d -> d.copy(relatedProjects = it) } }, { ArgusConfigDraft.RelatedProject() }, "Add Project", { it.id }) { row, update ->
          Field(row.path, "../api") { update(row.copy(path = it)) }
          Field(row.description, "What it is", mono = false) { update(row.copy(description = it)) }
        }
      }
    }
    ProjectSection.Workflow -> {
      SettingsGroup(title = "Branches") {
        SettingsRow("Default base branch", stacked = true) {
          ThemedTextField(draft.defaultBaseBranch, { v -> edit { it.copy(defaultBaseBranch = v) } }, "main", Modifier.fillMaxWidth(), mono = true, input = TextInput.Code)
        }
        SettingsToggleRow("Protect the default branch", draft.protectDefaultBranch, { v -> edit { it.copy(protectDefaultBranch = v) } }, description = "Argus never pushes to it.")
        SettingsToggleRow(
          "One session per stack", draft.oneSessionPerStack, { v -> edit { it.copy(oneSessionPerStack = v) } },
          description = "Agents asking for a session on a layer of another session's stack are sent to that session.",
        )
        SettingsRow("Fetch in the background") {
          MenuChip(
            "Fetch in the background", draft.autoFetchMinutes,
            (ArgusConfigDraft.AUTO_FETCH_OPTIONS + draft.autoFetchMinutes).distinct().sorted().map { PickerOption(it, if (it == 0) "Off" else "Every $it minutes") },
            { v -> edit { it.copy(autoFetchMinutes = v) } },
          )
        }
      }
      SettingsGroup(title = "Protected branches") { items(draft.protectedBranches, { draft.copy(protectedBranches = it) }, "release/*", "Add Branch")() }
    }
    ProjectSection.Agents -> {
      SettingsGroup(title = "New agents", footer = "Where an agent started from the project's home works. App default follows Settings.") {
        SettingsRow("Start in") {
          MenuChip(
            "Start in", draft.newAgentWorkspace,
            listOf(
              PickerOption("", "App default"),
              PickerOption(StartWorkspace.Kind.Current.rawValue, "Current checkout"),
              PickerOption(StartWorkspace.Kind.Worktree.rawValue, StartWorkspace.WORKTREE_LABEL),
            ),
            { v -> edit { it.copy(newAgentWorkspace = v) } },
          )
        }
      }
      SettingsGroup(title = "Claude account", footer = "What new sessions run as unless they pick another. A signed-out account falls back to the active one.") {
        SettingsRow("Run as") {
          MenuChip("Claude account", draft.claudeAccountId, projectAccountOptions(accounts.orEmpty(), draft.claudeAccountId), { v -> edit { it.copy(claudeAccountId = v) } })
        }
      }
      SettingsGroup(title = "Usage limits") {
        SettingsToggleRow("Continue after a limit resets", draft.autoContinueOnLimit, { v -> edit { it.copy(autoContinueOnLimit = v) } })
        SettingsToggleRow("Switch to another account at a limit", draft.autoSwitchAccountOnLimit, { v -> edit { it.copy(autoSwitchAccountOnLimit = v) } })
      }
      SettingsGroup(title = "Tools", footer = "Turn off what this project doesn't use.") {
        for ((id, name, description) in ArgusConfigDraft.TOOLS) {
          SettingsToggleRow(name, id !in draft.disabledTools, { on ->
            edit { it.copy(disabledTools = if (on) it.disabledTools - id else it.disabledTools + id) }
          }, description = description)
        }
      }
    }
    ProjectSection.Worktrees -> {
      SettingsGroup(title = "Reusable worktree folders", footer = "A deleted session's folder is kept for the next one, with its build caches.") {
        SettingsToggleRow("Reuse worktree folders", draft.worktreePoolEnabled, { v -> edit { it.copy(worktreePoolEnabled = v) } })
      }
      SettingsGroup(title = "Keep between sessions") { items(draft.worktreePoolKeep, { draft.copy(worktreePoolKeep = it) }, "node_modules", "Add Path")() }
    }
    ProjectSection.Automations -> {
      SettingsGroup(title = "Automations in this project") {
        SettingsRow("Autonomy cap") {
          MenuChip(
            "Autonomy cap", draft.autonomyCeiling,
            listOf(PickerOption<String?>(null, "No cap")) + ArgusConfigDraft.AUTONOMY_LEVELS.map { PickerOption<String?>(it, it.replace('_', ' ').replaceFirstChar(Char::uppercase)) },
            { v -> edit { it.copy(autonomyCeiling = v) } },
          )
        }
        SettingsRow("Paths they may not touch", description = "Comma separated globs.", stacked = true) {
          ThemedTextField(draft.automationPathDenylist, { v -> edit { it.copy(automationPathDenylist = v) } }, "infra/**, .github/**", Modifier.fillMaxWidth(), mono = true, input = TextInput.Code)
        }
      }
    }
    ProjectSection.Personal -> {
      val prefix by model.branchPrefix.collectAsState()
      SettingsGroup(title = "Just for you", footer = "Kept on this computer, never shared through Export.") {
        SettingsRow("Branch prefix", description = "New session branches start with it.", stacked = true) {
          Box(Modifier.fillMaxWidth()) {
            ThemedTextField(prefix, { model.branchPrefix.value = it }, "yourname/", Modifier.fillMaxWidth(), mono = true, input = TextInput.Code)
          }
        }
      }
    }
  }
}

/** Signed-in accounts, plus one an import named that isn't here, after "Use the active account". */
internal fun projectAccountOptions(accounts: List<RemoteClaudeAccount>, current: String): List<PickerOption<String>> {
  val signedIn = accounts.filter { it.email != null && !it.needsReauth }
  return listOf(PickerOption("", "Use the active account")) +
    signedIn.map { PickerOption(it.id, it.displayName) } +
    listOfNotNull(PickerOption(current, "Unavailable account").takeIf { current.isNotEmpty() && signedIn.none { a -> a.id == current } })
}
