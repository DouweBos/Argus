package dev.houwert.argus.desktop.code

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.CodeWorkspace
import dev.houwert.argus.core.code.FileNames
import dev.houwert.argus.core.code.FileTree
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.desktop.shell.ContextMenuBox
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The worktree as folders; a file opens through [open] (a navigation), the one on screen is lit and
 * revealed. Right-click for file actions; Enter or F2 renames the row last clicked, Delete deletes it,
 * Ctrl+C and Ctrl+X copy and cut it, Ctrl+V pastes there.
 */
@Composable
internal fun FileTreeView(
  context: ShellContext,
  workspace: CodeWorkspace,
  selected: String?,
  open: (String) -> Unit,
  modifier: Modifier = Modifier,
  /** Paths with changes, for Show Diff in Git. */
  changed: Set<String> = emptySet(),
) {
  val files by workspace.files.collectAsState()
  val emptyFolders by workspace.emptyFolders.collectAsState()
  val all = files ?: run {
    Loading("Loading files", modifier.fillMaxSize())
    return
  }
  val scope = rememberCoroutineScope()
  val tree = remember(all, emptyFolders) { FileTree.of(all, emptyFolders) }
  val shown by rememberUpdatedState(selected)
  val controller = remember(workspace) {
    FileTreeController(context, workspace, scope) { shown }.apply { expanded = selected?.let(FileTree::ancestors).orEmpty() }
  }
  LaunchedEffect(selected) {
    selected?.let { controller.expanded = controller.expanded + FileTree.ancestors(it) }
    controller.selection = selected
  }
  val rows = remember(tree, controller.expanded, controller.edit) { TreeItem.of(tree.rows(controller.expanded), controller.edit) }
  val state = rememberLazyListState()
  LaunchedEffect(selected, rows.size) {
    val index = rows.indexOfFirst { it.key == selected }
    if (index >= 0 && state.layoutInfo.visibleItemsInfo.none { it.index == index }) state.scrollToItem(maxOf(0, index - 6))
  }
  val focus = remember { FocusRequester() }
  val selectedTarget = { controller.selection?.let { path -> if (path in all) TreeTarget.FileAt(path) else TreeTarget.FolderAt(path) } }
  Column(modifier.fillMaxSize()) {
    controller.failure?.let { message ->
      Text(
        message,
        Modifier.fillMaxWidth().argusClickable(rememberInteraction(), label = "Dismiss", ripple = false) { controller.failure = null }
          .padding(horizontal = 12.dp, vertical = 6.dp),
        color = ArgusTheme.colors.error, style = argusFont(12),
      )
    }
    ContextMenuBox(Modifier.weight(1f), menu = { dismiss -> FileTreeMenu(controller, TreeTarget.Root, dismiss) }) {
      LazyColumn(
        Modifier.fillMaxSize().padding(vertical = 4.dp).focusRequester(focus).focusable()
          .onPreviewKeyEvent { event ->
            if (event.type != KeyEventType.KeyDown || controller.edit != null) return@onPreviewKeyEvent false
            val target = selectedTarget()
            val shortcut = event.isCtrlPressed || event.isMetaPressed
            when {
              shortcut && event.key == Key.V -> controller.pasteable?.let { controller.paste((target ?: TreeTarget.Root).folder) } != null
              target == null -> false
              shortcut && (event.key == Key.C || event.key == Key.X) -> { controller.copy(target, cut = event.key == Key.X); true }
              event.key == Key.Enter || event.key == Key.F2 -> { controller.beginRename(target); true }
              event.key == Key.Delete -> { controller.deleting = target; true }
              else -> false
            }
          },
        state,
      ) {
        items(rows, key = { it.key }) { item ->
          when (item) {
            is TreeItem.Field -> NameField(controller, item)
            is TreeItem.Entry -> {
              val row = item.row
              val isOpen = row.path in controller.expanded
              val target = if (row.node.isDirectory) TreeTarget.FolderAt(row.path) else TreeTarget.FileAt(row.path)
              val diff = if (row.path in changed) {
                { context.navigate(ArgusRoute.SessionGit(workspace.sessionId, GitRoute.WorkingFile(row.path))) }
              } else null
              ContextMenuBox(menu = { dismiss -> FileTreeMenu(controller, target, dismiss, diff) }) {
                TreeRow(row, isOpen, row.path == (controller.selection ?: selected)) {
                  controller.selection = row.path
                  runCatching { focus.requestFocus() }
                  if (row.node.isDirectory) {
                    controller.expanded = if (isOpen) controller.expanded - row.path else controller.expanded + row.path
                  } else {
                    open(row.path)
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  controller.deleting?.let { target ->
    val name = FileNames.name(target.path)
    val what = if (target.isFolder) "“$name” and everything in it" else "“$name”"
    val unsaved = if (controller.hasUnsavedEdits(target)) " Your unsaved changes to it will be lost." else ""
    ConfirmDialog(
      title = if (controller.canTrash) "Move $what to the trash?" else "Delete $what permanently?",
      message = (if (controller.canTrash) "" else "This desktop has no trash Argus can use, so this can't be undone.") + unsaved,
      confirmLabel = if (controller.canTrash) "Move to Trash" else "Delete",
      destructive = true,
      onConfirm = { controller.delete(target) },
      onDismiss = { controller.deleting = null },
    )
  }
}

/** A row of the tree as drawn: an entry, or the inline name field (a new item leads its folder, a rename takes its row's place). */
private sealed interface TreeItem {
  val key: String

  data class Entry(val row: FileTree.Row) : TreeItem { override val key get() = row.path }

  data class Field(val depth: Int, val initial: String, val isFolder: Boolean) : TreeItem {
    override val key get() = "\u0000edit"
  }

  companion object {
    fun of(rows: List<FileTree.Row>, edit: TreeEdit?): List<TreeItem> {
      val out = ArrayList<TreeItem>(rows.size + 1)
      if (edit is TreeEdit.Create && edit.parent.isEmpty()) out += Field(0, "", edit.folder)
      for (row in rows) {
        if (edit is TreeEdit.Rename && edit.path == row.path) {
          out += Field(row.depth, row.node.name, edit.folder)
          continue
        }
        out += Entry(row)
        if (edit is TreeEdit.Create && edit.parent == row.path) out += Field(row.depth + 1, "", edit.folder)
      }
      return out
    }
  }
}

/** Enter keeps the name, Escape drops it, as does clicking away from an empty one; the stem starts selected. */
@Composable
private fun NameField(controller: FileTreeController, item: TreeItem.Field) {
  val theme = ArgusTheme.colors
  val stem = FileNames.split(item.initial, item.isFolder).first
  var value by remember(item) { mutableStateOf(TextFieldValue(item.initial, TextRange(0, stem.length))) }
  var focused by remember(item) { mutableStateOf(false) }
  var done by remember(item) { mutableStateOf(false) }
  val focus = remember { FocusRequester() }
  LaunchedEffect(item) { runCatching { focus.requestFocus() } }
  val error = controller.editError
  Column(Modifier.fillMaxWidth().padding(start = (12 + item.depth * 14).dp, end = 8.dp, top = 2.dp, bottom = 2.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
      Spacer(Modifier.size(11.dp))
      FileTypeIcon(value.text.ifEmpty { if (item.isFolder) "folder" else "file" }, Modifier.size(15.dp), isDirectory = item.isFolder)
      BasicTextField(
        value,
        { value = it; controller.editError = null },
        Modifier.weight(1f).focusRequester(focus)
          .onFocusChanged {
            if (it.isFocused) focused = true
            else if (focused && !done) controller.commit(value.text)
          }
          .onPreviewKeyEvent { event ->
            if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
            when (event.key) {
              Key.Enter -> { controller.commit(value.text); true }
              Key.Escape -> { done = true; controller.cancelEdit(); true }
              else -> false
            }
          }
          .background(theme.bg, RoundedCornerShape(4.dp))
          .border(1.dp, if (error == null) theme.accent else theme.error, RoundedCornerShape(4.dp))
          .padding(horizontal = 4.dp, vertical = 2.dp),
        textStyle = argusFont(13).copy(color = theme.text),
        cursorBrush = SolidColor(theme.accent),
        singleLine = true,
        decorationBox = { field ->
          Box {
            if (value.text.isEmpty()) Text(if (item.isFolder) "Folder name" else "File name", color = theme.textMuted, style = argusFont(13))
            field()
          }
        },
      )
    }
    error?.let { Text(it, Modifier.padding(start = 36.dp, top = 2.dp), color = theme.error, style = argusFont(11)) }
  }
}

@Composable
private fun TreeRow(row: FileTree.Row, expanded: Boolean, selected: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 4.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(5.dp), label = row.node.name, ripple = false, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(5.dp))
      .padding(start = (8 + row.depth * 14).dp, end = 8.dp, top = 3.dp, bottom = 3.dp),
    horizontalArrangement = Arrangement.spacedBy(5.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (row.node.isDirectory) {
      Icon(if (expanded) ArgusIcon.chevronDown else ArgusIcon.chevronRight, null, Modifier.size(11.dp), tint = theme.textMuted)
    } else {
      Spacer(Modifier.size(11.dp))
    }
    FileTypeIcon(row.path, Modifier.size(15.dp), isDirectory = row.node.isDirectory, isExpanded = expanded)
    Text(row.node.name, color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
}
