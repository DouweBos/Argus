package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.core.git.StatusEntry
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.QuietCheckbox
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.components.SectionLabel
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** Changes: the staged and unstaged files with the commit box under them, the focused file's diff beside. */
@Composable
internal fun WorkingCopyView(workspace: GitWorkspace, focused: GitRoute.WorkingFile?, go: (GitRoute) -> Unit) {
  SplitPanes(
    leftWidth = 280.dp,
    left = {
      Column(Modifier.fillMaxSize()) {
        ChangedFiles(workspace, focused, go, Modifier.weight(1f))
        CommitBox(workspace)
      }
    },
    right = {
      val unstaged by workspace.unstaged.collectAsState()
      val staged by workspace.staged.collectAsState()
      val file = focused?.let { if (it.staged) staged[it.path] else unstaged[it.path] }
      when {
        focused == null -> QuietEmptyState(Icon.changes, "Select a file to see its changes", Modifier.fillMaxSize())
        file == null -> QuietEmptyState(Icon.check, "No changes left in ${focused.path.substringAfterLast('/')}", Modifier.fillMaxSize())
        else -> StageableDiffView(workspace, file, staged = focused.staged)
      }
    },
  )
}

@Composable
private fun ChangedFiles(workspace: GitWorkspace, focused: GitRoute.WorkingFile?, go: (GitRoute) -> Unit, modifier: Modifier) {
  val copy by workspace.copy.collectAsState()
  val loaded by workspace.loaded.collectAsState()
  val scope = rememberCoroutineScope()
  var discarding by remember { mutableStateOf<StatusEntry?>(null) }
  if (loaded && copy.isClean) {
    QuietEmptyState(Icon.check, "No changes", modifier.fillMaxSize())
    return
  }
  LazyColumn(modifier.fillMaxWidth().padding(vertical = 6.dp)) {
    if (copy.conflicted.isNotEmpty()) {
      item { ListHeader("Conflicts", copy.conflicted.size) }
      items(copy.conflicted, key = { "c:" + it.path }) { entry ->
        GitFileRow(entry.path, "U", selected = false, onClick = { go(GitRoute.ConflictFile(entry.path)) })
      }
    }
    if (copy.staged.isNotEmpty()) {
      item {
        ListHeader("Staged", copy.staged.size) {
          Btn("Unstage all", tone = ButtonTone.Ghost, small = true, hugs = true) { scope.launch { workspace.unstageAll() } }
        }
      }
      items(copy.staged, key = { "s:" + it.path }) { entry ->
        val route = GitRoute.WorkingFile(entry.path, staged = true)
        GitFileRow(entry.path, entry.badge(staged = true), focused == route, onClick = { go(route) }) {
          RowIconButton(Icon.undo, "Unstage") { scope.launch { workspace.unstage(entry.path) } }
        }
      }
    }
    if (copy.unstaged.isNotEmpty()) {
      item {
        ListHeader("Changes", copy.unstaged.size) {
          Btn("Stage all", tone = ButtonTone.Ghost, small = true, hugs = true) { scope.launch { workspace.stageAll() } }
        }
      }
      items(copy.unstaged, key = { "u:" + it.path }) { entry ->
        val route = GitRoute.WorkingFile(entry.path)
        GitFileRow(entry.path, entry.badge(staged = false), focused == route, onClick = { go(route) }) {
          RowIconButton(Icon.trash, "Discard changes") { discarding = entry }
          RowIconButton(Icon.plus, "Stage") { scope.launch { workspace.stage(entry.path) } }
        }
      }
    }
  }
  discarding?.let { entry ->
    ConfirmDialog(
      title = "Discard changes to ${entry.path.substringAfterLast('/')}?",
      message = if (entry.isUntracked) "The file is deleted. This can't be undone." else "Its working-tree changes are lost. This can't be undone.",
      confirmLabel = "Discard",
      destructive = true,
      onConfirm = { scope.launch { workspace.discard(entry.path) } },
      onDismiss = { discarding = null },
    )
  }
}

@Composable
private fun ListHeader(title: String, count: Int, trailing: @Composable () -> Unit = {}) {
  Row(
    Modifier.fillMaxWidth().height(30.dp).padding(start = 14.dp, end = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    SectionLabel(title, Modifier.weight(1f), count = count)
    trailing()
  }
}

/** The summary and description in one field, amend, and Commit; Ctrl+Enter commits from the field. */
@Composable
private fun CommitBox(workspace: GitWorkspace) {
  val theme = ArgusTheme.colors
  val copy by workspace.copy.collectAsState()
  val scope = rememberCoroutineScope()
  var message by remember(workspace) { mutableStateOf("") }
  var amend by remember(workspace) { mutableStateOf(false) }
  var busy by remember { mutableStateOf(false) }
  val canCommit = !busy && (amend || (copy.staged.isNotEmpty() && message.isNotBlank()))
  val commit = {
    if (canCommit) {
      busy = true
      scope.launch {
        if (workspace.commit(message, amend) != null) {
          message = ""
          amend = false
        }
        busy = false
      }
    }
  }
  Column(
    Modifier.fillMaxWidth().background(theme.bgSecondary).padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    ThemedTextField(
      message, { message = it }, "Commit message",
      Modifier.onPreviewKeyEvent { event ->
        val submit = event.type == KeyEventType.KeyDown && event.key == Key.Enter && (event.isCtrlPressed || event.isMetaPressed)
        if (submit) commit()
        submit
      },
      multiline = true, lines = 3..8,
    )
    Row(verticalAlignment = Alignment.CenterVertically) {
      QuietCheckbox("Amend last commit", amend, { on ->
        amend = on
        if (on && message.isBlank()) scope.launch { workspace.lastCommitMessage()?.let { message = it.trim() } }
      })
      Box(Modifier.weight(1f))
      Btn(if (amend) "Amend" else "Commit", small = true, hugs = true, busy = busy, enabled = canCommit, onClick = commit)
    }
    if (copy.staged.isEmpty() && !amend) {
      Text("Stage changes to commit them.", color = theme.textMuted, style = argusFont(11))
    }
  }
}
