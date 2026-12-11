package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.sessions.SessionGroupTriage
import dev.houwert.argus.core.sessions.SessionGrouping
import dev.houwert.argus.core.sessions.SessionListRow
import dev.houwert.argus.core.sessions.SessionSearch
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.stores.RootPull
import dev.houwert.argus.core.stores.loadGitStatus
import dev.houwert.argus.core.stores.moveProjectToFolder
import dev.houwert.argus.core.stores.pullRoot
import dev.houwert.argus.core.stores.reorderProject
import dev.houwert.argus.core.stores.setProjectColor
import dev.houwert.argus.core.stores.setProjectMuted
import dev.houwert.argus.ui.projects.ProjectColorPanel
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import dev.houwert.argus.kit.protocol.isUnavailable
import dev.houwert.argus.kit.protocol.isVolumeMissing
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.ProjectBadge
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.icons.SfSymbol
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.sessions.FoldedSessionsLabel
import dev.houwert.argus.ui.sessions.MutedGlyph
import dev.houwert.argus.ui.sessions.SessionRow
import dev.houwert.argus.ui.sessions.SessionRowMenuItems
import dev.houwert.argus.ui.sessions.SessionTriageSheet
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** What every project block in the sidebar shares. */
class SidebarProjectContext(
  val model: DesktopModel,
  val grouping: SessionGrouping,
  val sessionsByRepo: Map<String, List<RemoteSession>>,
  val search: String,
  val folded: Set<String>,
  val layout: ProjectFolderLayout,
  /** The host takes a project colour; an older one would fail the call. */
  val canSetColor: Boolean,
  val drag: SidebarDrag,
  val toggleFold: (String) -> Unit,
  val prompt: (SidebarPrompt) -> Unit,
  val triage: (SessionTriageSheet) -> Unit,
)

/** A project's header and its sessions; [indent] when it sits in a folder. */
fun LazyListScope.sidebarProject(context: SidebarProjectContext, project: RemoteProject, indent: Dp) {
  val search = context.search.trim()
  val groups = context.grouping.sessionGroups(project.repoRoot)
    .filter { group -> search.isEmpty() || SessionSearch.matches(group.label, search) || SessionSearch.matches(group.session?.branch.orEmpty(), search) }
  val sessions = context.sessionsByRepo[project.repoRoot].orEmpty()
  val all = context.sessionsByRepo.values.flatten()
  val isFolded = project.repoRoot in context.folded && search.isEmpty()
  item("project:${project.repoRoot}") {
    ProjectHeaderRow(context, project, sessions, isFolded, indent)
  }
  if (isFolded) return
  val triaged = SessionGroupTriage(groups.filter { !it.isRoot })
  val rows = SessionListRow.make(triaged.needsYou + triaged.active, all)
  items(rows.filterIsInstance<SessionListRow.Session>(), key = { "${project.repoRoot}:${it.key}" }) { row ->
    val session = row.group.session ?: return@items
    val route by context.model.route.collectAsState()
    SidebarSessionRow(context.model, session, row, selected = route.sessionId == session.id, indent, onPrompt = context.prompt, onTriage = context.triage)
  }
  if (triaged.folded.isNotEmpty()) {
    item("folded:${project.repoRoot}") {
      Box(Modifier.padding(start = 34.dp + indent, top = 2.dp, bottom = 6.dp)) { FoldedSessionsLabel(triaged.foldedLabel, expanded = false) }
    }
  }
}

@Composable
private fun ProjectHeaderRow(context: SidebarProjectContext, project: RemoteProject, sessions: List<RemoteSession>, folded: Boolean, indent: Dp) {
  val model = context.model
  val theme = ArgusTheme.colors
  val root = sessions.firstOrNull { it.kind == RemoteSessionKind.projectRoot && !it.isUnavailable }
  val route by model.route.collectAsState()
  val interaction = rememberInteraction()
  val selected = root != null && route.sessionId == root.id
  val gitStatus by model.host.gitStatusBySession.collectAsState()
  val pulling by model.host.pullingRootIds.collectAsState()
  val scope = rememberCoroutineScope()
  val toggle = { context.toggleFold(project.repoRoot) }
  val move = { folderId: String? -> scope.launch { model.host.moveProjectToFolder(project.repoRoot, folderId) }; Unit }
  val folderId = project.folderId?.takeIf { id -> context.layout.section(id) != null }
  val drag = context.drag
  var picking by remember { mutableStateOf(false) }
  // Dropping on a project puts the dragged one just before it, in its folder or at the top level.
  val target = SidebarDropTarget(folderId, beforeRepoRoot = project.repoRoot)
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
      MoveToFolderMenuItem(
        context.layout.allFolders.filter { it.folder.id != folderId }, if (folderId != null) "Remove from Folder" else null, dismiss, move,
        onPick = { track("move_to_folder") },
      ) { context.prompt(SidebarPrompt.NewFolder(project)) }
      if (context.canSetColor) {
        DropdownMenuItem({ Text("Color") }, { dismiss(); picking = true }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.palette, null) })
      }
      // An older host sends no flag and can't mute.
      project.notificationsMuted?.let { muted ->
        DropdownMenuItem(
          { Text(if (muted) "Unmute Notifications" else "Mute Notifications") },
          { dismiss(); scope.launch { model.host.setProjectMuted(project.repoRoot, !muted) } },
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(if (muted) ArgusIcon.notifications else ArgusIcon.bellSlash, null) },
        )
      }
      DropdownMenuItem({ Text(if (folded) "Expand" else "Collapse") }, { dismiss(); toggle() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(if (folded) ArgusIcon.chevronDown else ArgusIcon.chevronRight, null) })
      HorizontalDivider()
      DropdownMenuItem(
        { Text("Remove Project", color = theme.error) },
        { dismiss(); track("remove_project"); context.prompt(SidebarPrompt.RemoveProject(project)) },
        modifier = Modifier.pointingHand(),
        leadingIcon = { Icon(ArgusIcon.trash, null, tint = theme.error) },
      )
    },
  ) {
    Row(
      Modifier.fillMaxWidth().padding(start = 8.dp + indent, end = 8.dp)
        .alpha(if (drag.project?.repoRoot == project.repoRoot) 0.5f else 1f)
        .sidebarDropTarget(drag, "project:${project.repoRoot}", target)
        .sidebarDragSource(drag, project) { dragged, to -> scope.launch { model.host.reorderProject(dragged.repoRoot, to.folderId, to.beforeRepoRoot) } }
        .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = project.name) { if (root != null) model.navigate(ArgusRoute.Session(root.id)) else toggle() }
        .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(6.dp))
        .dropInsertionLine(drag.hovered == target, gap = 10.dp)
        .padding(horizontal = 6.dp, vertical = 5.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      ProjectBadge(project.name, key = project.repoRoot, size = 18.dp)
      Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
          project.name, Modifier.weight(1f, fill = false), color = theme.text, style = argusFont(13, FontWeight.SemiBold), maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        if (project.notificationsMuted == true) MutedGlyph()
      }
      if (interaction.hovered) {
        FlatIconButton(ArgusIcon.plus, "New session in ${project.name}", size = 22.dp) { model.showNewSession(project.repoRoot) }
      }
      FlatIconButton(if (folded) ArgusIcon.chevronRight else ArgusIcon.chevronDown, if (folded) "Expand" else "Collapse", size = 22.dp, onClick = toggle)
    }
    LookPopover(picking, { picking = false }) {
      ProjectColorPanel(project.name, project.repoRoot, project.color, { color -> scope.launch { model.host.setProjectColor(project.repoRoot, color) } })
    }
  }
}

@Composable
private fun SidebarSessionRow(
  model: DesktopModel,
  session: RemoteSession,
  row: SessionListRow.Session,
  selected: Boolean,
  indent: Dp,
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
      Modifier.fillMaxWidth().padding(start = 8.dp + indent, end = 8.dp)
        .argusClickable(interaction, enabled = !session.isVolumeMissing, shape = shape, label = "Open ${row.group.label}") { model.navigate(ArgusRoute.Session(session.id)) }
        .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
        .padding(start = 8.dp, end = 6.dp, top = 1.dp, bottom = 1.dp),
    ) {
      SessionRow(
        session, row.group.agents, caption = row.placement.caption, indent = row.placement.indent, stacked = row.placement.stacked,
      )
    }
  }
}
