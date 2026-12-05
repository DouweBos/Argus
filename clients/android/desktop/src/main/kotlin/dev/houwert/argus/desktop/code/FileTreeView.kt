package dev.houwert.argus.desktop.code

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.CodeWorkspace
import dev.houwert.argus.core.code.FileTree
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** The worktree as folders; a file opens through [open] (a navigation), the one on screen is lit and revealed. */
@Composable
internal fun FileTreeView(workspace: CodeWorkspace, selected: String?, open: (String) -> Unit, modifier: Modifier = Modifier) {
  val files by workspace.files.collectAsState()
  val all = files ?: run {
    Loading("Loading files", modifier.fillMaxSize())
    return
  }
  val tree = remember(all) { FileTree.of(all) }
  var expanded by remember(workspace) { mutableStateOf(selected?.let(FileTree::ancestors).orEmpty()) }
  LaunchedEffect(selected) { selected?.let { expanded = expanded + FileTree.ancestors(it) } }
  val rows = remember(tree, expanded) { tree.rows(expanded) }
  val state = rememberLazyListState()
  LaunchedEffect(selected, rows.size) {
    val index = rows.indexOfFirst { it.path == selected }
    if (index >= 0 && state.layoutInfo.visibleItemsInfo.none { it.index == index }) state.scrollToItem(maxOf(0, index - 6))
  }
  LazyColumn(modifier.fillMaxSize().padding(vertical = 4.dp), state) {
    items(rows, key = { it.path }) { row ->
      val isOpen = row.path in expanded
      TreeRow(row, isOpen, row.path == selected) {
        if (row.node.isDirectory) expanded = if (isOpen) expanded - row.path else expanded + row.path else open(row.path)
      }
    }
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
      androidx.compose.foundation.layout.Spacer(Modifier.size(11.dp))
    }
    FileTypeIcon(row.path, Modifier.size(15.dp), isDirectory = row.node.isDirectory, isExpanded = expanded)
    Text(row.node.name, color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
}
