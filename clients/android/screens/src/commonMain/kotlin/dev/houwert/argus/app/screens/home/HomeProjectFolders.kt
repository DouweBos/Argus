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
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.core.projects.CollapsedProjectFolders
import dev.houwert.argus.core.projects.FolderPlacement
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.projects.ProjectFolderSection
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.createProjectFolder
import dev.houwert.argus.core.stores.deleteProjectFolder
import dev.houwert.argus.core.stores.moveProjectToFolder
import dev.houwert.argus.core.stores.renameProjectFolder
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
  /** A new folder, taking [moving] straight in when made from a project's menu. */
  data class New(val moving: RemoteProject? = null) : FolderPrompt
  data class Rename(val folder: ProjectFolder) : FolderPrompt
  data class Delete(val folder: ProjectFolder, val projectCount: Int) : FolderPrompt
  /** Pick where a project goes: another folder, a new one, or the top level. */
  data class Move(val project: RemoteProject) : FolderPrompt
  /** A folder's colour and icon. */
  data class Look(val folder: ProjectFolder) : FolderPrompt
  /** A project's badge colour. */
  data class ProjectLook(val project: RemoteProject) : FolderPrompt
}

/** Home's projects, grouped as the sidebar groups them: folders (each folding shut) first, then the rest. */
fun LazyListScope.homeProjectFolders(
  layout: ProjectFolderLayout,
  collapsed: Set<String>,
  folds: CollapsedProjectFolders,
  hasControl: Boolean,
  /** The host takes folder colours and icons; older ones fail the call. */
  looksSupported: Boolean,
  prompt: (FolderPrompt) -> Unit,
  /** Moves a folder just before another, or last when null; null on hosts without folders. */
  reorderFolder: ((folderId: String, beforeFolderId: String?) -> Unit)?,
  project: LazyListScope.(RemoteProject) -> Unit,
) {
  for (section in layout.folders) {
    val shut = section.folder.id in collapsed
    val id = section.folder.id
    val move = reorderFolder?.let { reorder ->
      FolderMoves(layout.shiftFolder(id, up = true), layout.shiftFolder(id, up = false)) { to -> reorder(id, to.beforeFolderId) }
    }
    item("folder:${section.folder.id}") {
      FolderHeader(section, shut, hasControl, looksSupported, prompt, move) {
        Telemetry.capture(TelemetryEvent.ProjectFolderToggled(folds.toggle(section.folder.id)))
      }
    }
    if (!shut) for (p in section.projects) project(p)
  }
  for (p in layout.topLevel) project(p)
}

/** A folder menu's Move up / Move down: where each would put it, null at that end. */
private class FolderMoves(val up: FolderPlacement?, val down: FolderPlacement?, val apply: (FolderPlacement) -> Unit)

@Composable
private fun FolderHeader(
  section: ProjectFolderSection, collapsed: Boolean, hasControl: Boolean, looksSupported: Boolean,
  prompt: (FolderPrompt) -> Unit, moves: FolderMoves?, toggle: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val folder = section.folder
  Column {
    HorizontalDivider(color = theme.borderSubtle)
    Row(Modifier.fillMaxWidth().padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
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
              moves?.up?.let { to -> DropdownMenuItem({ Text("Move up") }, { dismiss(); moves.apply(to) }, leadingIcon = { Icon(Icon.chevronUp, null) }) }
              moves?.down?.let { to -> DropdownMenuItem({ Text("Move down") }, { dismiss(); moves.apply(to) }, leadingIcon = { Icon(Icon.chevronDown, null) }) }
              HorizontalDivider()
              DropdownMenuItem(
                { Text("Delete folder", color = theme.error) }, { dismiss(); prompt(FolderPrompt.Delete(folder, section.projects.size)) },
                leadingIcon = { Icon(Icon.trash, null, tint = theme.error) },
              )
            }
          },
        ) {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icon.folder(folder.icon), null, Modifier.size(20.dp), tint = folderTint(folder.color))
            Text(folder.name, Modifier.weight(1f), color = theme.text, style = argusFont(17, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${section.projects.size}", color = theme.textMuted, style = ArgusTheme.typography.caption)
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
      onConfirm = { name -> scope.launch { host.createProjectFolder(name, moving = prompt.moving?.repoRoot) } },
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
      text = { Text(ProjectFolderLayout.deleteMessage(prompt.projectCount)) },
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
          for (folder in folders.filter { it.id != prompt.project.folderId }) {
            MoveChoice(Icon.folder, folder.name) { move(folder.id) }
          }
          MoveChoice(Icon.newFolder, "New folder", accent = true) { show(FolderPrompt.New(prompt.project)) }
          if (prompt.project.folderId != null) MoveChoice(Icon.removeFromFolder, "Remove from folder") { move(null) }
        }
      },
      confirmButton = {},
      dismissButton = { TextButton(dismiss) { Text("Cancel") } },
    )
  }
}

@Composable
private fun MoveChoice(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, accent: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  PressableRow(label, Modifier.padding(vertical = 12.dp), onClick = onClick) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
      Icon(icon, null, Modifier.size(18.dp), tint = theme.accent)
      Text(label, color = if (accent) theme.accent else theme.text, style = ArgusTheme.typography.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
  }
}
