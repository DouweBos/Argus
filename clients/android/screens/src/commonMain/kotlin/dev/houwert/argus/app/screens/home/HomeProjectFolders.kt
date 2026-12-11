package dev.houwert.argus.app.screens.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.core.projects.CollapsedProjectFolders
import dev.houwert.argus.core.projects.FolderPlacement
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.projects.ProjectFolderRow
import dev.houwert.argus.core.projects.ProjectFolderSection
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.createProjectFolder
import dev.houwert.argus.core.stores.deleteProjectFolder
import dev.houwert.argus.core.stores.moveProjectToFolder
import dev.houwert.argus.core.stores.renameProjectFolder
import dev.houwert.argus.core.stores.reorderProjectFolder
import dev.houwert.argus.core.stores.setProjectColor
import dev.houwert.argus.core.stores.setProjectFolderAppearance
import dev.houwert.argus.ui.platform.ChoiceSheet
import dev.houwert.argus.ui.projects.FolderLookPanel
import dev.houwert.argus.ui.projects.ProjectColorPanel
import dev.houwert.argus.ui.projects.folderTint
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.TextPromptDialog
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** A question Home asks before changing the computer's project folders. */
sealed interface FolderPrompt {
  /** A new folder inside [parentId] (null: the top level), taking [moving] straight in when made from a project's menu. */
  data class New(val moving: RemoteProject? = null, val parentId: String? = null) : FolderPrompt
  data class Rename(val folder: ProjectFolder) : FolderPrompt
  /** [nested]: the folder sits in another, which takes its contents. */
  data class Delete(val folder: ProjectFolder, val projectCount: Int, val folderCount: Int = 0, val nested: Boolean = false) : FolderPrompt
  /** Pick where a project goes: another folder, a new one, or the top level. */
  data class Move(val project: RemoteProject) : FolderPrompt
  /** Pick where a folder goes: inside another (never its own subtree or too deep), or the top level. */
  data class MoveFolder(val folder: ProjectFolder) : FolderPrompt
  /** A folder's colour and icon. */
  data class Look(val folder: ProjectFolder) : FolderPrompt
  /** A project's badge colour. */
  data class ProjectLook(val project: RemoteProject) : FolderPrompt
}

/** How far each nested folder level indents on Home; a top-level folder's projects sit flush. */
val HomeFolderIndent = 12.dp

/** Home's projects, grouped as the sidebar groups them: folders (each a tree folding shut) first, then the rest. */
fun LazyListScope.homeProjectFolders(
  layout: ProjectFolderLayout,
  collapsed: Set<String>,
  folds: CollapsedProjectFolders,
  hasControl: Boolean,
  /** The host takes folder colours and icons; older ones fail the call. */
  looksSupported: Boolean,
  prompt: (FolderPrompt) -> Unit,
  /** Moves a folder into a parent (null: top level), before another or last there; null on hosts without folders. */
  reorderFolder: ((folderId: String, parentId: String?, beforeFolderId: String?) -> Unit)?,
  /** A project, indented by its folder's nesting. */
  project: LazyListScope.(RemoteProject, Dp) -> Unit,
) {
  for (row in layout.rows(collapsed)) when (row) {
    is ProjectFolderRow.Folder -> {
      val section = row.section
      val id = section.folder.id
      val menu = reorderFolder?.let { reorder ->
        FolderMoves(layout.shiftFolder(id, up = true), layout.shiftFolder(id, up = false), layout.canCreateInside(id), canMove = layout.moveTargets(id).isNotEmpty() || section.parentId != null) { to ->
          reorder(id, to.parentId, to.beforeFolderId)
        }
      }
      item("folder:$id") {
        FolderHeader(section, row.collapsed, hasControl, looksSupported, prompt, menu) {
          Telemetry.capture(TelemetryEvent.ProjectFolderToggled(folds.toggle(id)))
        }
      }
    }
    is ProjectFolderRow.Project -> project(row.project, HomeFolderIndent * (row.depth - 1).coerceAtLeast(0))
  }
}

/** A folder menu's moves: Move up / Move down (null at that end), whether New folder inside and Move to folder fit. */
private class FolderMoves(
  val up: FolderPlacement?,
  val down: FolderPlacement?,
  val canCreateInside: Boolean,
  val canMove: Boolean,
  val apply: (FolderPlacement) -> Unit,
)

@Composable
private fun FolderHeader(
  section: ProjectFolderSection, collapsed: Boolean, hasControl: Boolean, looksSupported: Boolean,
  prompt: (FolderPrompt) -> Unit, moves: FolderMoves?, toggle: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val folder = section.folder
  Column {
    HorizontalDivider(color = theme.borderSubtle)
    Row(Modifier.fillMaxWidth().padding(start = HomeFolderIndent * (section.depth - 1), end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
      IconBtn(if (collapsed) Icon.chevronRight else Icon.chevronDown, if (collapsed) "Expand ${folder.name}" else "Collapse ${folder.name}", size = 14.dp, tint = theme.textMuted) { toggle() }
      Box(Modifier.weight(1f)) {
        PressableRow(
          folder.name, Modifier.padding(vertical = 10.dp), onClick = toggle,
          menu = { dismiss ->
            DropdownMenuItem({ Text(if (collapsed) "Expand" else "Collapse") }, { dismiss(); toggle() }, leadingIcon = { Icon(if (collapsed) Icon.chevronDown else Icon.chevronRight, null) })
            if (hasControl) {
              DropdownMenuItem({ Text("Rename") }, { dismiss(); prompt(FolderPrompt.Rename(folder)) }, leadingIcon = { Icon(Icon.pencil, null) })
              if (looksSupported) {
                DropdownMenuItem({ Text("Color and icon") }, { dismiss(); prompt(FolderPrompt.Look(folder)) }, leadingIcon = { Icon(Icon.palette, null) })
              }
              if (moves?.canCreateInside == true) {
                DropdownMenuItem({ Text("New folder inside") }, { dismiss(); prompt(FolderPrompt.New(parentId = folder.id)) }, leadingIcon = { Icon(Icon.newFolder, null) })
              }
              if (moves?.canMove == true) {
                DropdownMenuItem({ Text("Move to folder") }, { dismiss(); prompt(FolderPrompt.MoveFolder(folder)) }, leadingIcon = { Icon(Icon.moveToFolder, null) })
              }
              moves?.up?.let { to -> DropdownMenuItem({ Text("Move up") }, { dismiss(); moves.apply(to) }, leadingIcon = { Icon(Icon.chevronUp, null) }) }
              moves?.down?.let { to -> DropdownMenuItem({ Text("Move down") }, { dismiss(); moves.apply(to) }, leadingIcon = { Icon(Icon.chevronDown, null) }) }
              HorizontalDivider()
              DropdownMenuItem(
                { Text("Delete folder", color = theme.error) }, { dismiss(); prompt(FolderPrompt.Delete(folder, section.projects.size, section.children.size, nested = section.parentId != null)) },
                leadingIcon = { Icon(Icon.trash, null, tint = theme.error) },
              )
            }
          },
        ) {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icon.folder(folder.icon), null, Modifier.size(20.dp), tint = folderTint(folder.color))
            Text(folder.name, Modifier.weight(1f), color = theme.text, style = argusFont(17, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${section.projectCount}", color = theme.textMuted, style = ArgusTheme.typography.caption)
          }
        }
      }
    }
  }
}

/** The dialog for [prompt]; the edit runs in [scope], which must outlive the dialog. */
@Composable
fun FolderPromptDialog(host: HostStore, scope: CoroutineScope, folders: List<ProjectFolder>, prompt: FolderPrompt, show: (FolderPrompt?) -> Unit) {
  val theme = ArgusTheme.colors
  val dismiss = { show(null) }
  when (prompt) {
    is FolderPrompt.New -> TextPromptDialog(
      "New folder", "", "Create",
      onConfirm = { name -> scope.launch { host.createProjectFolder(name, moving = prompt.moving?.repoRoot, parentId = prompt.parentId) } },
      onDismiss = dismiss,
    )
    is FolderPrompt.Rename -> TextPromptDialog(
      "Rename folder", prompt.folder.name, "Rename",
      onConfirm = { name -> scope.launch { host.renameProjectFolder(prompt.folder.id, name) } },
      onDismiss = dismiss,
    )
    is FolderPrompt.Delete -> AlertDialog(
      dismiss,
      title = { Text("Delete ${prompt.folder.name}?") },
      text = { Text(ProjectFolderLayout.deleteMessage(prompt.projectCount, prompt.folderCount, prompt.nested)) },
      confirmButton = { TextButton({ dismiss(); scope.launch { host.deleteProjectFolder(prompt.folder.id) } }) { Text("Delete", color = theme.error) } },
      dismissButton = { TextButton(dismiss) { Text("Cancel") } },
    )
    is FolderPrompt.Look -> {
      val folder = folders.firstOrNull { it.id == prompt.folder.id } ?: prompt.folder
      ChoiceSheet(dismiss) {
        FolderLookPanel(folder.name, folder.color, folder.icon, { color, icon -> scope.launch { host.setProjectFolderAppearance(folder.id, color, icon) } }, Modifier.navigationBarsPadding())
      }
    }
    is FolderPrompt.ProjectLook -> {
      val projects by host.projects.collectAsState()
      val project = projects.firstOrNull { it.repoRoot == prompt.project.repoRoot } ?: prompt.project
      ChoiceSheet(dismiss) {
        ProjectColorPanel(project.name, project.repoRoot, project.color, { color -> scope.launch { host.setProjectColor(project.repoRoot, color) } }, Modifier.navigationBarsPadding())
      }
    }
    is FolderPrompt.Move -> AlertDialog(
      dismiss,
      title = { Text("Move ${prompt.project.name}") },
      text = {
        Column {
          fun move(folderId: String?) { dismiss(); scope.launch { host.moveProjectToFolder(prompt.project.repoRoot, folderId) } }
          for (section in ProjectFolderLayout.of(emptyList(), folders).allFolders.filter { it.folder.id != prompt.project.folderId }) {
            MoveChoice(Icon.folder, section.folder.name, depth = section.depth) { move(section.folder.id) }
          }
          MoveChoice(Icon.newFolder, "New folder", accent = true) { show(FolderPrompt.New(prompt.project)) }
          if (prompt.project.folderId != null) MoveChoice(Icon.removeFromFolder, "Remove from folder") { move(null) }
        }
      },
      confirmButton = {},
      dismissButton = { TextButton(dismiss) { Text("Cancel") } },
    )
    is FolderPrompt.MoveFolder -> AlertDialog(
      dismiss,
      title = { Text("Move ${prompt.folder.name}") },
      text = {
        Column {
          val layout = ProjectFolderLayout.of(emptyList(), folders)
          fun move(parentId: String?) { dismiss(); scope.launch { host.reorderProjectFolder(prompt.folder.id, parentId, null) } }
          for (section in layout.moveTargets(prompt.folder.id)) {
            MoveChoice(Icon.folder, section.folder.name, depth = section.depth) { move(section.folder.id) }
          }
          if (layout.section(prompt.folder.id)?.parentId != null) MoveChoice(Icon.removeFromFolder, "Top level") { move(null) }
        }
      },
      confirmButton = {},
      dismissButton = { TextButton(dismiss) { Text("Cancel") } },
    )
  }
}

@Composable
private fun MoveChoice(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, accent: Boolean = false, depth: Int = 1, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  PressableRow(label, Modifier.padding(start = HomeFolderIndent * (depth - 1), top = 12.dp, bottom = 12.dp), onClick = onClick) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
      Icon(icon, null, Modifier.size(18.dp), tint = theme.accent)
      Text(label, color = if (accent) theme.accent else theme.text, style = ArgusTheme.typography.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
  }
}
