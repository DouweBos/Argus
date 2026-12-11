package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.projects.ProjectFolderSection
import dev.houwert.argus.kit.protocol.generated.ProjectColor
import dev.houwert.argus.kit.protocol.generated.ProjectFolderIcon
import dev.houwert.argus.ui.projects.FolderLookPanel
import dev.houwert.argus.ui.projects.folderTint
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** How a row looks while a dragged project would land on it. */
@Composable
fun Modifier.dropHighlight(on: Boolean): Modifier {
  if (!on) return this
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(6.dp)
  return background(theme.accent.copy(alpha = 0.12f), shape).border(1.dp, theme.accent, shape)
}

/** How far each folder level indents its contents. */
val SidebarFolderIndent = 14.dp

/** A folder in the sidebar: its name and how many projects its subtree holds; a click folds it. */
@Composable
fun FolderHeaderRow(
  section: ProjectFolderSection,
  layout: ProjectFolderLayout,
  collapsed: Boolean,
  drag: SidebarDrag,
  toggle: () -> Unit,
  prompt: (SidebarPrompt) -> Unit,
  /** Null when the host predates folder colours and icons. */
  setLook: ((ProjectColor?, ProjectFolderIcon?) -> Unit)?,
  /** Moves the folder into a parent (null: the top level), just before another or last there. */
  reorder: (folderId: String, parentId: String?, beforeFolderId: String?) -> Unit,
) {
  val theme = ArgusTheme.colors
  val folder = section.folder
  val interaction = rememberInteraction()
  var picking by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(6.dp)
  val target = SidebarDropTarget(folder.id)
  val slots = folderSlots(section, layout, collapsed)
  val hovered = drag.hoveredFolder?.takeIf { it.anchor == folder.id }
  ContextMenuBox(
    Modifier.padding(top = 10.dp),
    menu = { dismiss ->
      DropdownMenuItem({ Text("Rename") }, { dismiss(); track("rename_folder"); prompt(SidebarPrompt.RenameFolder(folder)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.pencil, null) })
      if (setLook != null) {
        DropdownMenuItem({ Text("Color and Icon") }, { dismiss(); picking = true }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.palette, null) })
      }
      if (layout.canCreateInside(folder.id)) {
        DropdownMenuItem({ Text("New Folder Inside") }, { dismiss(); prompt(SidebarPrompt.NewFolder(parentId = folder.id)) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.newFolder, null) })
      }
      val targets = layout.moveTargets(folder.id)
      val out = if (section.parentId != null) "Top Level" else null
      if (targets.isNotEmpty() || out != null) {
        MoveToFolderMenuItem(targets, out, dismiss, move = { into -> reorder(folder.id, into, null) })
      }
      DropdownMenuItem({ Text(if (collapsed) "Expand" else "Collapse") }, { dismiss(); toggle() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(if (collapsed) ArgusIcon.chevronDown else ArgusIcon.chevronRight, null) })
      HorizontalDivider()
      DropdownMenuItem(
        { Text("Delete Folder", color = theme.error) },
        {
          dismiss(); track("delete_folder")
          prompt(SidebarPrompt.DeleteFolder(folder, section.projects.size, section.children.size, nested = section.parentId != null))
        },
        modifier = Modifier.pointingHand(),
        leadingIcon = { Icon(ArgusIcon.trash, null, tint = theme.error) },
      )
    },
  ) {
    Row(
      Modifier.fillMaxWidth().padding(start = 8.dp + SidebarFolderIndent * (section.depth - 1), end = 8.dp)
        .alpha(if (drag.folder?.id == folder.id) 0.5f else 1f)
        .sidebarDropTarget(drag, "folder:${folder.id}", target)
        .sidebarFolderHeaderTargets(drag, folder.id, slots.before, slots.inside, slots.after)
        .sidebarFolderDragSource(drag, folder) { dragged, to -> reorder(dragged.id, to.parentId, to.beforeFolderId) }
        .argusClickable(interaction, shape = shape, label = folder.name, onClick = toggle)
        .background(if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
        .dropHighlight(drag.hovered == target || hovered?.position == FolderDropPosition.Inside)
        .dropInsertionLine(hovered?.position == FolderDropPosition.Before, gap = 10.dp)
        .dropInsertionLine(hovered?.position == FolderDropPosition.After, gap = 10.dp, below = true)
        .padding(horizontal = 6.dp, vertical = 5.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(ArgusIcon.folder(folder.icon), null, Modifier.size(16.dp), tint = folderTint(folder.color))
      Text(folder.name, Modifier.weight(1f), color = theme.text, style = argusFont(13, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text("${section.projectCount}", color = theme.textMuted, style = argusFont(12))
      FlatIconButton(if (collapsed) ArgusIcon.chevronRight else ArgusIcon.chevronDown, if (collapsed) "Expand" else "Collapse", size = 22.dp, onClick = toggle)
    }
    if (setLook != null) LookPopover(picking, { picking = false }) { FolderLookPanel(folder.name, folder.color, folder.icon, setLook) }
  }
}

/** A folder header's drop slots for a dragged folder. */
class FolderSlots(val before: SidebarFolderDropTarget, val inside: SidebarFolderDropTarget, val after: SidebarFolderDropTarget)

/** Above it goes before it; inside goes last in it; below goes after it, or first in it when it shows its subfolders. */
fun folderSlots(section: ProjectFolderSection, layout: ProjectFolderLayout, collapsed: Boolean): FolderSlots {
  val id = section.folder.id
  val siblings = layout.siblingsOf(section)
  val next = siblings.getOrNull(siblings.indexOfFirst { it.folder.id == id } + 1)?.folder?.id
  val firstChild = section.children.firstOrNull()?.folder?.id
  val after = if (!collapsed && firstChild != null) {
    SidebarFolderDropTarget(id, firstChild, id, FolderDropPosition.After)
  } else {
    SidebarFolderDropTarget(section.parentId, next, id, FolderDropPosition.After)
  }
  return FolderSlots(
    SidebarFolderDropTarget(section.parentId, id, id, FolderDropPosition.Before),
    SidebarFolderDropTarget(id, null, id, FolderDropPosition.Inside),
    after,
  )
}

/** Shown while a project in a folder is dragged: drop it here to take it out. */
@Composable
fun TopLevelDropZone(drag: SidebarDrag) {
  val theme = ArgusTheme.colors
  val target = SidebarDropTarget(null)
  val on = drag.hovered == target
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)
      .sidebarDropTarget(drag, "top-level", target)
      .border(1.dp, if (on) theme.accent else theme.borderSubtle, RoundedCornerShape(6.dp))
      .dropHighlight(on)
      .padding(horizontal = 8.dp, vertical = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(ArgusIcon.removeFromFolder, null, Modifier.size(15.dp), tint = theme.textSecondary)
    Text("Remove from Folder", color = theme.textSecondary, style = argusFont(12))
  }
}

/** Shown at the end of the list while a project is dragged: drop it here to put it last at the top level. */
@Composable
fun TopLevelEndDropZone(drag: SidebarDrag) {
  val target = SidebarDropTarget(null, end = true)
  Box(
    Modifier.fillMaxWidth().height(32.dp).padding(horizontal = 8.dp)
      .sidebarDropTarget(drag, "top-level-end", target)
      .dropInsertionLine(drag.hovered == target, gap = 10.dp),
  )
}

/** Shown after the last folder while a folder is dragged: drop it here to put it last among the folders. */
@Composable
fun FoldersEndDropZone(drag: SidebarDrag) {
  val target = SidebarFolderDropTarget(null, null)
  Box(
    Modifier.fillMaxWidth().height(32.dp).padding(horizontal = 8.dp)
      .sidebarFolderDropTarget(drag, "folders-end", target)
      .dropInsertionLine(drag.hoveredFolder == target, gap = 10.dp),
  )
}

/**
 * Move to Folder: each folder in [targets] (indented by depth), a new one when [newFolder] is given,
 * and [out] (the way back to the top level) when it is not there already.
 */
@Composable
fun MoveToFolderMenuItem(
  targets: List<ProjectFolderSection>,
  out: String?,
  dismiss: () -> Unit,
  move: (String?) -> Unit,
  onPick: () -> Unit = {},
  newFolder: (() -> Unit)? = null,
) {
  var open by remember { mutableStateOf(false) }
  Box {
    DropdownMenuItem(
      { Text("Move to Folder") }, { open = true },
      modifier = Modifier.pointingHand(),
      leadingIcon = { Icon(ArgusIcon.moveToFolder, null) },
      trailingIcon = { Icon(ArgusIcon.chevronRight, null, Modifier.size(14.dp)) },
    )
    DropdownMenu(open, { open = false }, offset = DpOffset(180.dp, (-40).dp)) {
      for (section in targets) {
        val folder = section.folder
        DropdownMenuItem(
          { Text(folder.name) }, { open = false; dismiss(); onPick(); move(folder.id) },
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(ArgusIcon.folder(folder.icon), null, tint = folderTint(folder.color)) },
          contentPadding = PaddingValues(start = 12.dp + SidebarFolderIndent * (section.depth - 1), end = 12.dp),
        )
      }
      if (newFolder != null) {
        DropdownMenuItem({ Text("New Folder") }, { open = false; dismiss(); track("new_folder"); newFolder() }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.newFolder, null) })
      }
      if (out != null) {
        HorizontalDivider()
        DropdownMenuItem({ Text(out) }, { open = false; dismiss(); onPick(); move(null) }, modifier = Modifier.pointingHand(), leadingIcon = { Icon(ArgusIcon.removeFromFolder, null) })
      }
    }
  }
}

/** A popover under a sidebar row holding a look picker; each pick applies at once. */
@Composable
fun LookPopover(open: Boolean, onDismiss: () -> Unit, content: @Composable () -> Unit) {
  DropdownMenu(open, onDismiss, offset = DpOffset(8.dp, 4.dp), containerColor = ArgusTheme.colors.bg) { content() }
}
