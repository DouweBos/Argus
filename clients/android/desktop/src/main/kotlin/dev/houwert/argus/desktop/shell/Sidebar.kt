package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.platform.pointingHand
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import dev.houwert.argus.core.stores.reorderProjectFolder
import dev.houwert.argus.core.stores.setProjectFolderAppearance
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.projects.ProjectFolderRow
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.grouping
import dev.houwert.argus.core.stores.groupingFlow
import dev.houwert.argus.core.stores.loadGitStatus
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import dev.houwert.argus.kit.protocol.generated.RemoteSessionStatus
import dev.houwert.argus.kit.protocol.isUnavailable
import dev.houwert.argus.ui.components.ChromeSearchField
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.runnerupdates.RunnerUpdatesBanner
import dev.houwert.argus.ui.sessions.SessionTriageSheet
import dev.houwert.argus.ui.sessions.SessionTriageSheetDialog
import dev.houwert.argus.ui.theme.ArgusTheme

/** The workspace sidebar: search, the everyday screens, each project's sessions, then the occasional screens. */
@Composable
fun Sidebar(model: DesktopModel, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val host = model.host
  val route by model.route.collectAsState()
  val projects by host.projects.collectAsState()
  val sessionsByRepo by host.sessionsByRepo.collectAsState()
  val grouping by host.groupingFlow.collectAsState(host.grouping)
  var search by remember { mutableStateOf("") }
  val folded = remember { mutableStateOf(emptySet<String>()) }
  val folders by host.projectFolders.collectAsState()
  val looksSupported by host.supportsProjectLooks.collectAsState()
  val collapsedFolders by model.app.collapsedFolders.ids.collectAsState()
  val layout = ProjectFolderLayout.of(projects, folders)
  val drag = remember { SidebarDrag() }
  drag.folderTree = layout.tree
  var prompt by remember { mutableStateOf<SidebarPrompt?>(null) }
  var triage by remember { mutableStateOf<SessionTriageSheet?>(null) }
  val all = sessionsByRepo.values.flatten()
  fun toggleFolder(id: String) {
    DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarFolderToggled(model.app.collapsedFolders.toggle(id)))
  }
  val context = SidebarProjectContext(
    model, grouping, sessionsByRepo, search, folded.value, layout, looksSupported, drag,
    toggleFold = { root -> folded.value = if (root in folded.value) folded.value - root else folded.value + root },
    prompt = { prompt = it },
    triage = { triage = it },
  )
  // Once per set of ready roots, not per header: rows re-enter composition as the list scrolls.
  val readyRoots = all.filter { it.kind == RemoteSessionKind.projectRoot && it.status == RemoteSessionStatus.ready && !it.isUnavailable }.map { it.id }.toSet()
  LaunchedEffect(readyRoots) { for (id in readyRoots) host.loadGitStatus(id) }

  Column(modifier.background(theme.sidebar)) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
      ChromeSearchField(search, { search = it }, Modifier.weight(1f))
      AddProjectMenu(model) { prompt = SidebarPrompt.NewFolder() }
      FlatIconButton(ArgusIcon.compose, "New Session", size = 28.dp, enabled = projects.isNotEmpty()) { model.showNewSession(null) }
    }
    for (destination in SidebarDestination.primary) {
      SidebarNavRow(destination.title, destination.icon, destination.isOn(route)) { model.navigate(destination.route) }
    }
    Spacer(Modifier.height(8.dp))
    LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
      // Searching opens every folder, so a match is never hidden in a shut one.
      for (row in layout.rows(if (search.isBlank()) collapsedFolders else emptySet())) when (row) {
        is ProjectFolderRow.Folder -> item("folder:${row.section.folder.id}") {
          val folder = row.section.folder
          FolderHeaderRow(
            row.section, layout, row.collapsed, drag, toggle = { toggleFolder(folder.id) }, prompt = { prompt = it },
            setLook = if (looksSupported) {
              { color, icon -> model.app.scope.launch { host.setProjectFolderAppearance(folder.id, color, icon) } }
            } else {
              null
            },
            reorder = { id, parent, before -> model.app.scope.launch { host.reorderProjectFolder(id, parent, before) } },
          )
        }
        is ProjectFolderRow.Project -> if (row.depth > 0) sidebarProject(context, row.project, indent = SidebarFolderIndent * row.depth)
      }
      if (drag.folder != null) item("drop:folders-end") { FoldersEndDropZone(drag) }
      if (drag.project?.folderId != null) item("drop:top-level") { TopLevelDropZone(drag) }
      for (project in layout.topLevel) sidebarProject(context, project, indent = 0.dp)
      if (drag.project != null) item("drop:end") { TopLevelEndDropZone(drag) }
    }
    // Above the footer, so it never pushes the projects around.
    RunnerUpdatesBanner(host, hasControl = true, Modifier.padding(8.dp))
    SidebarFooter(model, route)
  }
  prompt?.let { current ->
    SidebarPromptDialog(host, current, model.app.scope, deleted = { id -> model.history.forget({ it.sessionId == id }) }) { prompt = null }
  }
  triage?.let { SessionTriageSheetDialog(host, it) { triage = null } }
}

@Composable
private fun AddProjectMenu(model: DesktopModel, newFolder: () -> Unit) {
  var open by remember { mutableStateOf(false) }
  val scope = androidx.compose.runtime.rememberCoroutineScope()
  Box {
    FlatIconButton(ArgusIcon.plus, "Add Project", size = 28.dp) { open = true }
    DropdownMenu(open, { open = false }) {
      DropdownMenuItem({ Text("Add Project") }, { open = false; scope.launch { model.chooseAndAddProject() } }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.folder, null) })
      DropdownMenuItem({ Text("Clone Repository") }, { open = false; model.navigate(ArgusRoute.CloneRepository) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.cloneRepository, null) })
      DropdownMenuItem({ Text("New Project from Blueprint") }, { open = false; model.navigate(ArgusRoute.NewProject()) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.blueprint, null) })
      HorizontalDivider()
      DropdownMenuItem({ Text("New Folder") }, { open = false; track("new_folder"); newFolder() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.newFolder, null) })
    }
  }
}

@Composable
private fun SidebarFooter(model: DesktopModel, route: ArgusRoute) {
  val theme = ArgusTheme.colors
  val usagePinned by model.usagePin.pinned.collectAsState()
  Column {
    HorizontalDivider(color = theme.borderSubtle)
    if (usagePinned) SidebarPinnedUsage(model)
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
      FlatIconButton(ArgusIcon.gear, "Settings", size = 28.dp) { model.navigate(ArgusRoute.Settings()) }
      Spacer(Modifier.weight(1f))
      for (destination in SidebarDestination.footer) {
        // Usage's right-click pins its session limits above this row.
        val pinMenu: (@Composable ColumnScope.(() -> Unit) -> Unit)? =
          if (destination.route is ArgusRoute.Usage) {
            { dismiss ->
              DropdownMenuItem(
                { Text(if (usagePinned) "Unpin from Sidebar" else "Pin to Sidebar") },
                { dismiss(); model.usagePin.set(!usagePinned) }, modifier = Modifier.pointingHand(),
              )
            }
          } else {
            null
          }
        ContextMenuBox(menu = pinMenu) {
          FlatIconButton(destination.icon, destination.title, selected = destination.isOn(route), size = 28.dp) { model.navigate(destination.route) }
        }
      }
      FlatIconButton(ArgusIcon.notifications, "Notifications", selected = route == ArgusRoute.Notifications, size = 28.dp) {
        model.navigate(ArgusRoute.Notifications)
      }
    }
  }
}

/** A right-click action, for telemetry: its name only. */
internal fun track(action: String) = DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarAction(action))
