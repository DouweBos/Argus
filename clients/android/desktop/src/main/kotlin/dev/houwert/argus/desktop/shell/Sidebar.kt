package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.platform.pointingHand
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.sessions.SessionGroupTriage
import dev.houwert.argus.core.sessions.SessionListRow
import dev.houwert.argus.core.sessions.SessionSearch
import dev.houwert.argus.core.stores.RootPull
import dev.houwert.argus.core.stores.grouping
import dev.houwert.argus.core.stores.groupingFlow
import dev.houwert.argus.core.stores.loadGitStatus
import dev.houwert.argus.core.stores.pullRoot
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import dev.houwert.argus.kit.protocol.generated.RemoteSessionStatus
import dev.houwert.argus.kit.protocol.isUnavailable
import dev.houwert.argus.ui.components.ChromeSearchField
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.ProjectBadge
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.icons.SfSymbol
import dev.houwert.argus.ui.sessions.FoldedSessionsLabel
import dev.houwert.argus.ui.sessions.SessionRow
import dev.houwert.argus.ui.sessions.SessionRowMenuItems
import dev.houwert.argus.ui.sessions.SessionTriageSheet
import dev.houwert.argus.ui.sessions.SessionTriageSheetDialog
import dev.houwert.argus.ui.sessions.SidebarSectionHeader
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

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
  var prompt by remember { mutableStateOf<SidebarPrompt?>(null) }
  var triage by remember { mutableStateOf<SessionTriageSheet?>(null) }
  val all = sessionsByRepo.values.flatten()
  // Once per set of ready roots, not per header: rows re-enter composition as the list scrolls.
  val readyRoots = all.filter { it.kind == RemoteSessionKind.projectRoot && it.status == RemoteSessionStatus.ready && !it.isUnavailable }.map { it.id }.toSet()
  LaunchedEffect(readyRoots) { for (id in readyRoots) host.loadGitStatus(id) }

  Column(modifier.background(theme.sidebar)) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
      ChromeSearchField(search, { search = it }, Modifier.weight(1f))
      AddProjectMenu(model)
      FlatIconButton(ArgusIcon.compose, "New Session", size = 28.dp, enabled = projects.isNotEmpty()) { model.showNewSession(null) }
    }
    for (destination in SidebarDestination.primary) {
      SidebarNavRow(destination.title, destination.icon, destination.isOn(route)) { model.navigate(destination.route) }
    }
    Spacer(Modifier.height(8.dp))
    LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
      for (project in projects) {
        val groups = grouping.sessionGroups(project.repoRoot)
          .filter { group -> search.isBlank() || SessionSearch.matches(group.label, search.trim()) || SessionSearch.matches(group.session?.branch.orEmpty(), search.trim()) }
        val sessions = sessionsByRepo[project.repoRoot].orEmpty()
        val isFolded = project.repoRoot in folded.value && search.isBlank()
        item("project:${project.repoRoot}") {
          ProjectHeaderRow(
            model, project, sessions, isFolded,
            toggle = { folded.value = if (project.repoRoot in folded.value) folded.value - project.repoRoot else folded.value + project.repoRoot },
            remove = { track("remove_project"); prompt = SidebarPrompt.RemoveProject(project) },
          )
        }
        if (isFolded) continue
        val triaged = SessionGroupTriage(groups.filter { !it.isRoot })
        val rows = SessionListRow.make(triaged.needsYou + triaged.active, all)
        items(rows.filterIsInstance<SessionListRow.Session>(), key = { "${project.repoRoot}:${it.key}" }) { row ->
          val session = row.group.session ?: return@items
          SidebarSessionRow(model, session, row, selected = route.sessionId == session.id, onPrompt = { prompt = it }, onTriage = { triage = it })
        }
        if (triaged.folded.isNotEmpty()) {
          item("folded:${project.repoRoot}") {
            Box(Modifier.padding(start = 34.dp, top = 2.dp, bottom = 6.dp)) { FoldedSessionsLabel(triaged.foldedLabel, expanded = false) }
          }
        }
      }
    }
    SidebarFooter(model, route)
  }
  prompt?.let { current ->
    SidebarPromptDialog(host, current, deleted = { id -> model.history.forget({ it.sessionId == id }) }) { prompt = null }
  }
  triage?.let { SessionTriageSheetDialog(host, it) { triage = null } }
}

@Composable
private fun ProjectHeaderRow(
  model: DesktopModel,
  project: RemoteProject,
  sessions: List<RemoteSession>,
  folded: Boolean,
  toggle: () -> Unit,
  remove: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val root = sessions.firstOrNull { it.kind == RemoteSessionKind.projectRoot && !it.isUnavailable }
  val route by model.route.collectAsState()
  val interaction = rememberInteraction()
  val selected = root != null && route.sessionId == root.id
  val gitStatus by model.host.gitStatusBySession.collectAsState()
  val pulling by model.host.pullingRootIds.collectAsState()
  val scope = androidx.compose.runtime.rememberCoroutineScope()
  ContextMenuBox(
    Modifier.padding(top = 10.dp),
    menu = { dismiss ->
      // Re-read on open: origin may have moved since the sidebar loaded it.
      if (root != null) LaunchedEffect(root.id) { model.host.loadGitStatus(root.id) }
      DropdownMenuItem({ Text("New Session") }, { dismiss(); track("new_session"); model.showNewSession(project.repoRoot) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.plus, null) })
      val offer = root?.let { RootPull.of(it, gitStatus[it.id]) }
      if (root != null && offer != null) {
        val id = root.id
        DropdownMenuItem(
          { Text("Pull ${offer.behind} Commit${if (offer.behind == 1) "" else "s"} from ${offer.upstream}") },
          {
            dismiss()
            scope.launch { model.host.pullRoot(id)?.let { DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarProjectPulled(it)) } }
          },
          enabled = id !in pulling,
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(SfSymbol["icloud.and.arrow.down"], null) },
        )
      }
      DropdownMenuItem({ Text("Project Settings") }, { dismiss(); track("project_settings"); model.navigate(ArgusRoute.ProjectSettings(project.repoRoot)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.gear, null) })
      DropdownMenuItem({ Text("Show in File Manager") }, { dismiss(); track("reveal"); model.reveal(project.repoRoot) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.folder, null) })
      DropdownMenuItem({ Text(if (folded) "Expand" else "Collapse") }, { dismiss(); toggle() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(if (folded) ArgusIcon.chevronDown else ArgusIcon.chevronRight, null) })
      HorizontalDivider()
      DropdownMenuItem({ Text("Remove Project", color = theme.error) }, { dismiss(); remove() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.trash, null, tint = theme.error) })
    },
  ) {
    Row(
      Modifier.fillMaxWidth().padding(horizontal = 8.dp)
        .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = project.name) { if (root != null) model.navigate(ArgusRoute.Session(root.id)) else toggle() }
        .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(6.dp))
        .padding(horizontal = 6.dp, vertical = 5.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      ProjectBadge(project.name, key = project.repoRoot, size = 18.dp)
      Text(project.name, Modifier.weight(1f), color = theme.text, style = argusFont(13, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (interaction.hovered) {
        FlatIconButton(ArgusIcon.plus, "New session in ${project.name}", size = 22.dp) { model.showNewSession(project.repoRoot) }
      }
      FlatIconButton(if (folded) ArgusIcon.chevronRight else ArgusIcon.chevronDown, if (folded) "Expand" else "Collapse", size = 22.dp, onClick = toggle)
    }
  }
}

@Composable
private fun SidebarSessionRow(
  model: DesktopModel,
  session: RemoteSession,
  row: SessionListRow.Session,
  selected: Boolean,
  onPrompt: (SidebarPrompt) -> Unit,
  onTriage: (SessionTriageSheet) -> Unit,
) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(6.dp)
  val worktree = session.kind != RemoteSessionKind.projectRoot
  ContextMenuBox(
    menu = { dismiss ->
      DropdownMenuItem({ Text("Rename") }, { dismiss(); track("rename"); onPrompt(SidebarPrompt.Rename(session)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.pencil, null) })
      if (worktree) {
        DropdownMenuItem({ Text("Merge into ${session.baseBranch ?: "Base"}") }, { dismiss(); track("merge"); onPrompt(SidebarPrompt.Merge(session)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.merge, null) })
      }
      HorizontalDivider()
      SessionRowMenuItems(model.host, session, dismiss, onTriage)
      if (worktree) {
        HorizontalDivider()
        DropdownMenuItem({ Text("Delete Session", color = theme.error) }, { dismiss(); track("delete"); onPrompt(SidebarPrompt.Delete(session)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.trash, null, tint = theme.error) })
      }
    },
  ) {
    Box(
      Modifier.fillMaxWidth().padding(horizontal = 8.dp)
        .argusClickable(interaction, enabled = !session.isUnavailable, shape = shape, label = "Open ${row.group.label}") { model.navigate(ArgusRoute.Session(session.id)) }
        .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
        .padding(start = 8.dp, end = 6.dp, top = 1.dp, bottom = 1.dp),
    ) {
      SessionRow(
        session, row.group.agents, caption = row.placement.caption, indent = row.placement.indent, stacked = row.placement.stacked,
      )
    }
  }
}

@Composable
private fun AddProjectMenu(model: DesktopModel) {
  var open by remember { mutableStateOf(false) }
  val scope = androidx.compose.runtime.rememberCoroutineScope()
  Box {
    FlatIconButton(ArgusIcon.plus, "Add Project", size = 28.dp) { open = true }
    DropdownMenu(open, { open = false }) {
      DropdownMenuItem({ Text("Add Project") }, { open = false; scope.launch { model.chooseAndAddProject() } }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.folder, null) })
      DropdownMenuItem({ Text("Clone Repository") }, { open = false; model.navigate(ArgusRoute.CloneRepository) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.cloneRepository, null) })
      DropdownMenuItem({ Text("New Project from Blueprint") }, { open = false; model.navigate(ArgusRoute.NewProject()) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.blueprint, null) })
    }
  }
}

@Composable
private fun SidebarFooter(model: DesktopModel, route: ArgusRoute) {
  val theme = ArgusTheme.colors
  Column {
    HorizontalDivider(color = theme.borderSubtle)
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
      FlatIconButton(ArgusIcon.gear, "Settings", size = 28.dp) { model.navigate(ArgusRoute.Settings()) }
      Spacer(Modifier.weight(1f))
      for (destination in SidebarDestination.footer) {
        FlatIconButton(destination.icon, destination.title, selected = destination.isOn(route), size = 28.dp) { model.navigate(destination.route) }
      }
      FlatIconButton(ArgusIcon.notifications, "Notifications", selected = route == ArgusRoute.Notifications, size = 28.dp) {
        model.navigate(ArgusRoute.Notifications)
      }
    }
  }
}

/** A right-click action, for telemetry: its name only. */
private fun track(action: String) = DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarAction(action))
