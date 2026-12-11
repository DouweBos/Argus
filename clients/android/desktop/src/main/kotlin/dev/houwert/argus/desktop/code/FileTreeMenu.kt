package dev.houwert.argus.desktop.code

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme

/** The file tree's right-click menu for a file, a folder or the worktree, grouped as an editor's file explorer has it. */
@Composable
internal fun ColumnScope.FileTreeMenu(
  controller: FileTreeController,
  target: TreeTarget,
  dismiss: () -> Unit,
  /** Show Diff in Git, for a file with changes. */
  showDiff: (() -> Unit)? = null,
) {
  val item: @Composable (String, Boolean, () -> Unit) -> Unit = { label, enabled, action ->
    DropdownMenuItem({ Text(label) }, { dismiss(); action() }, enabled = enabled, modifier = Modifier.pointingHand())
  }
  val root = target == TreeTarget.Root
  if (target is TreeTarget.FileAt && showDiff != null) {
    item("Show Diff in Git", true, showDiff)
    HorizontalDivider()
  }
  item("New File", true) { controller.beginCreate(target.folder, isFolder = false) }
  item("New Folder", true) { controller.beginCreate(target.folder, isFolder = true) }
  HorizontalDivider()
  item("Show in File Manager", true) { controller.reveal(target) }
  item("Open in Terminal", true) { controller.openTerminal(target) }
  HorizontalDivider()
  if (!root) {
    item("Cut", true) { controller.copy(target, cut = true) }
    item("Copy", true) { controller.copy(target, cut = false) }
  }
  item("Paste", controller.pasteable != null) { controller.paste(target.folder) }
  HorizontalDivider()
  item("Copy Path", true) { controller.copyPath(target, relative = false) }
  if (!root) item("Copy Relative Path", true) { controller.copyPath(target, relative = true) }
  if (!root) {
    HorizontalDivider()
    item("Rename", true) { controller.beginRename(target) }
    item("Duplicate", true) { controller.duplicate(target) }
    DropdownMenuItem(
      { Text(if (controller.canTrash) "Move to Trash" else "Delete", color = ArgusTheme.colors.error) },
      { dismiss(); controller.deleting = target },
      modifier = Modifier.pointingHand(),
    )
  }
}
