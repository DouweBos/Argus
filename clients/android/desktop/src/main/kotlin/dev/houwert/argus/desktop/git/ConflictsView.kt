package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.ConflictFile
import dev.houwert.argus.core.git.ConflictFile.Choice
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.core.git.abortOperation
import dev.houwert.argus.core.git.conflict
import dev.houwert.argus.core.git.continueOperation
import dev.houwert.argus.core.git.resolve
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.kit.protocol.generated.GitInProgressKind
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.PanelHeader
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/**
 * Conflicts: the merge, rebase or cherry-pick in progress with Continue and Abort, its conflicted
 * files, and the one in the route open in the resolver.
 */
@Composable
internal fun ConflictsView(workspace: GitWorkspace, focused: GitRoute.ConflictFile?, go: (GitRoute) -> Unit) {
  val copy by workspace.copy.collectAsState()
  val status by workspace.status.collectAsState()
  val scope = rememberCoroutineScope()
  var aborting by remember { mutableStateOf(false) }
  val kind = status?.inProgress?.kind
  Column(Modifier.fillMaxSize()) {
    if (kind != null) {
      OperationBar(kind, conflicts = copy.conflicted.size,
        onContinue = { scope.launch { if (workspace.continueOperation(kind)) go(GitRoute.History) } },
        onAbort = { aborting = true },
      )
    }
    SplitPanes(
      leftWidth = 240.dp,
      left = {
        if (copy.conflicted.isEmpty()) {
          QuietEmptyState(Icon.check, "No conflicts", Modifier.fillMaxSize(), message = if (kind != null) "Continue to finish the ${label(kind)}." else null)
        } else {
          LazyColumn(Modifier.fillMaxSize().padding(vertical = 6.dp)) {
            items(copy.conflicted, key = { it.path }) { entry ->
              GitFileRow(entry.path, "U", focused?.path == entry.path, onClick = { go(GitRoute.ConflictFile(entry.path)) })
            }
          }
        }
      },
      right = {
        val path = focused?.path
        if (path == null || copy.conflicted.none { it.path == path }) {
          QuietEmptyState(Icon.warning, if (path == null) "Pick a conflicted file" else "${path.substringAfterLast('/')} is resolved", Modifier.fillMaxSize())
        } else {
          Resolver(workspace, path) {
            copy.conflicted.firstOrNull { it.path != path }?.let { go(GitRoute.ConflictFile(it.path)) } ?: go(GitRoute.Conflicts)
          }
        }
      },
    )
  }
  if (aborting && kind != null) {
    ConfirmDialog(
      title = "Abort the ${label(kind)}?", message = "The repository goes back to how it was before it started.",
      confirmLabel = "Abort", destructive = true,
      onConfirm = { scope.launch { if (workspace.abortOperation(kind)) go(GitRoute.Working) } },
      onDismiss = { aborting = false },
    )
  }
}

private fun label(kind: GitInProgressKind) = when (kind) {
  GitInProgressKind.rebase -> "rebase"
  GitInProgressKind.cherryPick -> "cherry-pick"
  GitInProgressKind.bisect -> "bisect"
  else -> "merge"
}

@Composable
private fun OperationBar(kind: GitInProgressKind, conflicts: Int, onContinue: () -> Unit, onAbort: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().background(theme.warningSoft).padding(horizontal = 12.dp, vertical = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    val what = label(kind).replaceFirstChar { it.uppercase() }
    Text(
      if (conflicts > 0) "$what in progress, $conflicts ${if (conflicts == 1) "file" else "files"} to resolve" else "$what in progress, ready to continue",
      Modifier.weight(1f), color = theme.text, style = argusFont(12),
    )
    Btn("Abort", tone = ButtonTone.Ghost, small = true, hugs = true, onClick = onAbort)
    if (kind != GitInProgressKind.bisect) Btn("Continue", small = true, hugs = true, enabled = conflicts == 0, onClick = onContinue)
  }
}

/** One file's conflicts, each answered with ours, theirs or both; Mark resolved writes and stages the result. */
@Composable
private fun Resolver(workspace: GitWorkspace, path: String, onResolved: () -> Unit) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  var file by remember(path) { mutableStateOf<ConflictFile?>(null) }
  var choices by remember(path) { mutableStateOf(emptyMap<Int, Choice>()) }
  LaunchedEffect(path) { file = workspace.conflict(path)?.merged?.let(ConflictFile::parse) }
  val current = file ?: run {
    Loading("Reading ${path.substringAfterLast('/')}", Modifier.fillMaxSize())
    return
  }
  val result = current.resolve(choices)
  Column(Modifier.fillMaxSize()) {
    PanelHeader(path.substringAfterLast('/'), detail = "${choices.size} of ${current.conflicts.size} answered")
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      Btn("All ours", tone = ButtonTone.Ghost, small = true, hugs = true) { choices = current.conflicts.associate { it.index to Choice.Ours } }
      Btn("All theirs", tone = ButtonTone.Ghost, small = true, hugs = true) { choices = current.conflicts.associate { it.index to Choice.Theirs } }
      Box(Modifier.weight(1f))
      Btn("Mark resolved", small = true, hugs = true, enabled = result != null) {
        result?.let { contents -> scope.launch { if (workspace.resolve(path, contents)) onResolved() } }
      }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      for (part in current.parts) {
        when (part) {
          is ConflictFile.Part.Clean -> CodeLines(part.lines, theme.textMuted, Color.Transparent)
          is ConflictFile.Part.Conflict -> ConflictBlock(part, choices[part.index]) { choice -> choices = choices + (part.index to choice) }
        }
      }
    }
  }
}

@Composable
private fun ConflictBlock(conflict: ConflictFile.Part.Conflict, choice: Choice?, onChoose: (Choice) -> Unit) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(6.dp)
  Column(
    Modifier.fillMaxWidth().padding(vertical = 6.dp).border(1.dp, if (choice == null) theme.warning else theme.border, shape),
  ) {
    Row(Modifier.fillMaxWidth().background(theme.bgTertiary).padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      Text("Conflict ${conflict.index + 1}", Modifier.weight(1f), color = theme.textSecondary, style = argusFont(12, FontWeight.Medium), maxLines = 1, softWrap = false)
      for ((option, title) in listOf(Choice.Ours to "Ours", Choice.Theirs to "Theirs", Choice.OursThenTheirs to "Both")) {
        Btn(title, tone = if (choice == option) ButtonTone.Primary else ButtonTone.Ghost, small = true, hugs = true) { onChoose(option) }
      }
    }
    Side("Ours" + conflict.oursLabel.let { if (it.isEmpty()) "" else " · $it" }, conflict.ours, theme.successSoft, dimmed = choice == Choice.Theirs)
    Side("Theirs" + conflict.theirsLabel.let { if (it.isEmpty()) "" else " · $it" }, conflict.theirs, theme.accentSoft, dimmed = choice == Choice.Ours)
  }
}

@Composable
private fun Side(title: String, lines: List<String>, band: Color, dimmed: Boolean) {
  val theme = ArgusTheme.colors
  Column(Modifier.fillMaxWidth().background(if (dimmed) Color.Transparent else band).padding(vertical = 4.dp)) {
    Text(title, Modifier.padding(horizontal = 8.dp), color = theme.textMuted, style = argusFont(11))
    CodeLines(lines, if (dimmed) theme.textMuted else theme.text, Color.Transparent)
  }
}

@Composable
private fun CodeLines(lines: List<String>, color: Color, band: Color) {
  Box(Modifier.fillMaxWidth().background(band).padding(horizontal = 8.dp)) {
    Text(lines.joinToString("\n").ifEmpty { " " }, color = color, style = argusFont(12, mono = true), softWrap = false)
  }
}
