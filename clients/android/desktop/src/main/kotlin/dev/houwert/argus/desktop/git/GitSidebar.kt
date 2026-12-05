package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.DeleteOutcome
import dev.houwert.argus.core.git.GitRefs
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.core.git.checkout
import dev.houwert.argus.core.git.createBranch
import dev.houwert.argus.core.git.createTag
import dev.houwert.argus.core.git.deleteBranch
import dev.houwert.argus.core.git.deleteTag
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.desktop.shell.ContextMenuBox
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.SectionLabel
import dev.houwert.argus.ui.components.TextPromptDialog
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** A ref dialog the git panel is showing, asked for by the sidebar or a history row. */
internal sealed interface RefDialog {
  data class NewBranch(val from: String?) : RefDialog
  data class NewTag(val at: String?) : RefDialog
  data class DeleteBranch(val name: String, val force: Boolean) : RefDialog
  data class DeleteTag(val name: String) : RefDialog
}

/**
 * The refs sidebar: local and remote branches and tags. A row routes to the history filtered to
 * it, lit by the route; right-click checks out, branches from, or deletes it. [manages] is false off
 * the project root, where the host keeps branches read-only.
 */
@Composable
internal fun GitSidebar(
  workspace: GitWorkspace,
  refs: GitRefs,
  view: GitRoute,
  manages: Boolean,
  go: (GitRoute) -> Unit,
  ask: (RefDialog) -> Unit,
) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  fun run(block: suspend () -> Unit) { scope.launch { block() } }
  LazyColumn(Modifier.width(220.dp).fillMaxHeight().background(theme.bgSecondary).padding(vertical = 8.dp)) {
    item { Header("Branches", refs.local.size, if (manages) ({ ask(RefDialog.NewBranch(null)) }) else null) }
    items(refs.local, key = { "l:" + it.name }) { branch ->
      val menu: (@Composable androidx.compose.foundation.layout.ColumnScope.(() -> Unit) -> Unit)? = if (!manages) null else { dismiss ->
        if (!branch.isCurrent) MenuItem("Check out", dismiss) { run { workspace.checkout(branch.name) } }
        MenuItem("New branch from here", dismiss) { ask(RefDialog.NewBranch(branch.name)) }
        MenuItem("New tag here", dismiss) { ask(RefDialog.NewTag(branch.name)) }
        if (!branch.isCurrent) MenuItem("Delete", dismiss) { ask(RefDialog.DeleteBranch(branch.name, force = false)) }
      }
      ContextMenuBox(menu = menu) {
        RefRow(
          if (branch.isCurrent) ArgusIcon.check else ArgusIcon.branch, branch.name,
          detail = aheadBehind(branch.ahead.toInt(), branch.behind.toInt()),
          selected = view == GitRoute.Branches(branch.name),
          current = branch.isCurrent,
        ) { go(GitRoute.Branches(branch.name)) }
      }
    }
    if (refs.remoteOnly.isNotEmpty()) {
      item { Header("Remote", refs.remoteOnly.size, null) }
      items(refs.remoteOnly, key = { "r:" + it.name }) { branch ->
        val menu: (@Composable androidx.compose.foundation.layout.ColumnScope.(() -> Unit) -> Unit)? = if (!manages) null else { dismiss ->
          MenuItem("Check out", dismiss) { run { workspace.checkout(branch.branchName) } }
        }
        ContextMenuBox(menu = menu) {
          RefRow(ArgusIcon.web, branch.name, selected = view == GitRoute.Branches(branch.name)) { go(GitRoute.Branches(branch.name)) }
        }
      }
    }
    item { Header("Tags", refs.tags.size, if (manages) ({ ask(RefDialog.NewTag(null)) }) else null) }
    items(refs.tags, key = { "t:" + it.name }) { tag ->
      val menu: (@Composable androidx.compose.foundation.layout.ColumnScope.(() -> Unit) -> Unit)? = if (!manages) null else { dismiss ->
        MenuItem("Delete", dismiss) { ask(RefDialog.DeleteTag(tag.name)) }
      }
      ContextMenuBox(menu = menu) {
        RefRow(ArgusIcon.pin, tag.name, selected = view == GitRoute.Tags(tag.name)) { go(GitRoute.Tags(tag.name)) }
      }
    }
  }
}

/** The ref dialogs: new branch or tag, and deleting one (asking again to force an unmerged branch). */
@Composable
internal fun RefDialogHost(workspace: GitWorkspace, dialog: RefDialog?, onDismiss: () -> Unit, reopen: (RefDialog) -> Unit) {
  val scope = rememberCoroutineScope()
  fun run(block: suspend () -> Unit) { scope.launch { block() } }
  when (val open = dialog) {
    null -> Unit
    is RefDialog.NewBranch -> TextPromptDialog(
      title = if (open.from == null) "New branch" else "New branch from ${open.from}",
      initial = "", confirmLabel = "Create and check out", placeholder = "Branch name",
      onConfirm = { name -> run { workspace.createBranch(name, open.from) } },
      onDismiss = { onDismiss() },
    )
    is RefDialog.NewTag -> TextPromptDialog(
      title = if (open.at == null) "New tag at HEAD" else "New tag at ${open.at}",
      initial = "", confirmLabel = "Create tag", placeholder = "Tag name",
      onConfirm = { name -> run { workspace.createTag(name, open.at) } },
      onDismiss = { onDismiss() },
    )
    is RefDialog.DeleteBranch -> ConfirmDialog(
      title = if (open.force) "${open.name} isn't merged. Delete it anyway?" else "Delete ${open.name}?",
      message = if (open.force) "Its commits that aren't on another branch are lost." else null,
      confirmLabel = "Delete", destructive = true,
      onConfirm = {
        run {
          if (workspace.deleteBranch(open.name, open.force) == DeleteOutcome.Unmerged) reopen(RefDialog.DeleteBranch(open.name, force = true))
        }
      },
      onDismiss = { onDismiss() },
    )
    is RefDialog.DeleteTag -> ConfirmDialog(
      title = "Delete tag ${open.name}?", confirmLabel = "Delete", destructive = true,
      onConfirm = { run { workspace.deleteTag(open.name) } },
      onDismiss = { onDismiss() },
    )
  }
}


@Composable
internal fun MenuItem(label: String, dismiss: () -> Unit, onClick: () -> Unit) {
  DropdownMenuItem(
    text = { Text(label, style = argusFont(13), color = ArgusTheme.colors.text) },
    onClick = {
      dismiss()
      onClick()
    },
    modifier = Modifier.pointingHand(),
  )
}

@Composable
private fun Header(title: String, count: Int, onAdd: (() -> Unit)?) {
  Row(
    Modifier.fillMaxWidth().height(30.dp).padding(start = 14.dp, end = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    SectionLabel(title, Modifier.weight(1f), count = count)
    if (onAdd != null) RowIconButton(ArgusIcon.plus, "New ${title.lowercase().removeSuffix("es").removeSuffix("s")}", onAdd)
  }
}

@Composable
private fun RefRow(icon: ImageVector, name: String, selected: Boolean, detail: String? = null, current: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 6.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = name, ripple = false, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(6.dp))
      .padding(horizontal = 8.dp, vertical = 5.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(icon, null, Modifier.size(13.dp), tint = if (current) theme.accent else theme.textMuted)
    Text(name, Modifier.weight(1f), color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (detail != null) Text(detail, color = theme.textMuted, style = argusFont(11))
  }
}

private fun aheadBehind(ahead: Int, behind: Int): String? = buildString {
  if (ahead > 0) append("↑$ahead")
  if (behind > 0) append(if (isEmpty()) "↓$behind" else " ↓$behind")
}.ifEmpty { null }
