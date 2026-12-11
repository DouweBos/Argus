package dev.houwert.argus.desktop.code

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.CodeWorkspace
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.desktop.git.rememberGitWorkspace
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.ui.code.CodeEditor
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.kit.protocol.generated.CodeReadOnlyReason
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import dev.houwert.argus.core.code.CodeLanguage
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The code panel at `/sessions/:id/code?path=&line=`: the file tree, the open tabs and the file in
 * the route. Opening a file anywhere (tree, tab, quick open, a diff's View file) is one navigation.
 */
@Composable
fun CodePanel(context: ShellContext, route: ArgusRoute.SessionCode, modifier: Modifier = Modifier) {
  val host = context.host
  val navigate: (ArgusRoute) -> Unit = context::navigate
  val theme = ArgusTheme.colors
  val workspace = rememberCodeWorkspace(host, route.id)
  val git = rememberGitWorkspace(host, route.id)
  val files by workspace.files.collectAsState()
  val copy by git.copy.collectAsState()
  var quickOpen by remember { mutableStateOf(false) }
  var closing by remember { mutableStateOf<String?>(null) }
  val language = rememberCodeLanguage(host, route.id)
  val tabScope = rememberCoroutineScope()
  val closeTab: (String) -> Unit = { closed ->
    tabScope.launch { language.close(closed) }
    val next = workspace.close(closed)
    if (closed == route.filePath) navigate(ArgusRoute.SessionCode(route.id, next))
  }
  val openFrom: (String, String) -> Unit = { path, source ->
    CodeWorkspaces.openSources[route.id] = source
    navigate(ArgusRoute.SessionCode(route.id, path))
  }
  val open: (String) -> Unit = { openFrom(it, "tree") }
  LaunchedEffect(route.filePath) {
    val path = route.filePath ?: return@LaunchedEffect
    val fresh = path !in workspace.documents.value
    val source = CodeWorkspaces.openSources.remove(route.id) ?: "link"
    val doc = workspace.open(path) ?: return@LaunchedEffect
    if (fresh) DesktopTelemetry.capture(DesktopTelemetryEvent.EditorFileOpened(source, doc.isReadOnly, CodeLanguage.languageId(path) != null))
  }
  val focus = remember { androidx.compose.ui.focus.FocusRequester() }
  LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
  Box(
    modifier.fillMaxSize().background(theme.bg)
      .focusRequester(focus).focusable()
      .onPreviewKeyEvent { event ->
        val quick = event.type == KeyEventType.KeyDown && event.key == Key.P && (event.isCtrlPressed || event.isMetaPressed)
        if (quick) quickOpen = true
        quick
      },
  ) {
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
      val showsTree = maxWidth >= 720.dp
      Row(Modifier.fillMaxSize()) {
        if (showsTree) {
          Column(Modifier.width(240.dp).fillMaxHeight().background(theme.bgSecondary)) {
            TreeHeader { quickOpen = true }
            FileTreeView(context, workspace, route.filePath, open, changed = (copy.staged + copy.unstaged).mapTo(HashSet()) { it.path })
          }
          Box(Modifier.width(1.dp).fillMaxHeight().background(theme.border))
        }
        Column(Modifier.weight(1f).fillMaxHeight()) {
          TabStrip(workspace, route.filePath, { openFrom(it, "tab") }, onQuickOpen = { quickOpen = true }) { closed ->
            if (workspace.documents.value[closed]?.isDirty == true) closing = closed else closeTab(closed)
          }
          Box(Modifier.weight(1f).fillMaxWidth()) { Editor(host, workspace, language, route, navigate) }
        }
      }
    }
    closing?.let { path ->
      ConfirmDialog(
        title = "Close ${path.substringAfterLast('/')} without saving?",
        message = "Your edits to it are lost.",
        confirmLabel = "Close", destructive = true,
        onConfirm = { closeTab(path) },
        onDismiss = { closing = null },
      )
    }
    if (quickOpen) {
      QuickOpenOverlay(
        files.orEmpty(),
        boost = (copy.staged + copy.unstaged).mapTo(HashSet()) { it.path },
        onOpen = { path, searched ->
          quickOpen = false
          DesktopTelemetry.capture(DesktopTelemetryEvent.QuickOpenUsed(opened = true, searched = searched))
          openFrom(path, "quick_open")
        },
        onDismiss = { searched ->
          quickOpen = false
          DesktopTelemetry.capture(DesktopTelemetryEvent.QuickOpenUsed(opened = false, searched = searched))
        },
      )
    }
  }
}

@Composable
private fun TreeHeader(onQuickOpen: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().height(36.dp).padding(start = 14.dp, end = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text("Files", Modifier.weight(1f), color = theme.textSecondary, style = argusFont(12))
    dev.houwert.argus.desktop.git.RowIconButton(Icon.search, "Go to file (Ctrl+P)", onQuickOpen)
  }
}

@Composable
private fun TabStrip(workspace: CodeWorkspace, current: String?, open: (String) -> Unit, onQuickOpen: () -> Unit, close: (String) -> Unit) {
  val theme = ArgusTheme.colors
  val tabs by workspace.tabs.collectAsState()
  val documents by workspace.documents.collectAsState()
  Row(
    Modifier.fillMaxWidth().height(36.dp).background(theme.bgSecondary).padding(horizontal = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
      for (path in tabs) Tab(path, path == current, dirty = documents[path]?.isDirty == true, onClick = { open(path) }, onClose = { close(path) })
    }
    dev.houwert.argus.desktop.git.RowIconButton(Icon.search, "Go to file (Ctrl+P)", onQuickOpen)
  }
}

@Composable
private fun Tab(path: String, selected: Boolean, dirty: Boolean, onClick: () -> Unit, onClose: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.height(28.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = path, ripple = false, onClick = onClick)
      .background(if (selected) theme.bg else if (interaction.hovered) theme.bgHover else Color.Transparent, RoundedCornerShape(6.dp))
      .padding(start = 8.dp, end = 2.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(5.dp),
  ) {
    FileTypeIcon(path, Modifier.size(14.dp))
    Text(path.substringAfterLast('/'), color = if (selected) theme.text else theme.textSecondary, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (dirty) Box(Modifier.size(6.dp).background(theme.textSecondary, RoundedCornerShape(3.dp)))
    dev.houwert.argus.desktop.git.RowIconButton(Icon.close, "Close ${path.substringAfterLast('/')}", onClose)
  }
}

/** The file in the route, editable unless the host says it can't be; Ctrl+S saves. */
@Composable
private fun Editor(host: HostStore, workspace: CodeWorkspace, lsp: CodeLanguage, route: ArgusRoute.SessionCode, navigate: (ArgusRoute) -> Unit) {
  val theme = ArgusTheme.colors
  val documents by workspace.documents.collectAsState()
  val connection by host.connection.collectAsState()
  val diagnostics by lsp.diagnostics.collectAsState()
  var hoverAt by remember(route.filePath) { mutableStateOf<Int?>(null) }
  var hover by remember(route.filePath) { mutableStateOf<String?>(null) }
  var caret by remember(route.filePath) { mutableStateOf(0) }
  val error by workspace.error.collectAsState()
  val scope = rememberCoroutineScope()
  var conflict by remember { mutableStateOf<String?>(null) }
  val path = route.filePath ?: run {
    QuietEmptyState(Icon.file, "Open a file", Modifier.fillMaxSize(), message = "Pick one from the tree, or press Ctrl+P.")
    return
  }
  val doc = documents[path] ?: run {
    QuietEmptyState(Icon.file, if (error != null) "Couldn't open ${path.substringAfterLast('/')}" else "Opening ${path.substringAfterLast('/')}", Modifier.fillMaxSize(), message = error)
    return
  }
  val language = remember(path) { SyntaxLanguage.detect(path, doc.text.lineSequence().firstOrNull()) }
  // Sends the buffer a moment after typing stops, and again after a reconnect.
  LaunchedEffect(path, doc.version, connection) {
    if (connection != Transport.State.Ready) return@LaunchedEffect
    delay(if (doc.version == 1L) 0 else 300)
    lsp.sync(path, doc.text, doc.version)
  }
  LaunchedEffect(hoverAt) {
    hover = null
    val offset = hoverAt ?: return@LaunchedEffect
    delay(450)
    hover = lsp.hover(path, doc.text, offset)?.contents?.takeIf { it.isNotBlank() }
  }
  val problems = diagnostics[path].orEmpty()
  val jump: (Int) -> Unit = { offset ->
    scope.launch {
      val target = lsp.definition(path, doc.text, offset).firstOrNull() ?: return@launch
      CodeWorkspaces.openSources[route.id] = "definition"
      navigate(ArgusRoute.SessionCode(route.id, target.relativePath, target.range.start.line.toInt() + 1))
    }
  }
  val save = {
    scope.launch {
      val outcome = workspace.save(path)
      DesktopTelemetry.capture(DesktopTelemetryEvent.EditorFileSaved(outcome.name.lowercase()))
      if (outcome == CodeWorkspace.SaveOutcome.Conflict) conflict = path
    }
  }
  Column(Modifier.fillMaxSize()) {
    doc.disk.readOnlyReason?.let { reason ->
      Text(
        "Read-only: " + when (reason) {
          CodeReadOnlyReason.binary -> "a binary file."
          CodeReadOnlyReason.tooLarge -> "too large to edit here."
          else -> "not UTF-8 text."
        },
        Modifier.fillMaxWidth().background(theme.bgSecondary).padding(horizontal = 10.dp, vertical = 6.dp),
        color = theme.textSecondary, style = argusFont(12),
      )
    }
    Box(Modifier.weight(1f)) {
      CodeEditor(
        doc.text, { workspace.edit(path, it) }, language, Modifier.fillMaxSize(),
        readOnly = doc.isReadOnly, focusLine = route.line,
        decorations = remember(problems, doc.text, theme) { diagnosticDecorations(problems, doc.text, theme) },
        onCaret = { caret = it },
        onKey = { event ->
          val down = event.type == KeyEventType.KeyDown
          val saving = down && event.key == Key.S && (event.isCtrlPressed || event.isMetaPressed)
          val definition = down && event.key == Key.F12
          if (saving) save()
          if (definition) jump(caret)
          saving || definition
        },
        onHover = { offset, _ -> if (offset != hoverAt) hoverAt = offset },
        onJump = jump,
      )
      hover?.let { HoverCard(it, Modifier.align(Alignment.BottomEnd).padding(12.dp)) }
    }
    ProblemsBar(problems, doc.text) { line ->
      CodeWorkspaces.openSources[route.id] = "diagnostic"
      navigate(ArgusRoute.SessionCode(route.id, path, line))
    }
  }
  conflict?.let { conflicted ->
    ConfirmDialog(
      title = "${conflicted.substringAfterLast('/')} changed on disk",
      message = "Someone else saved it since you opened it. Overwrite their version with yours, or reload and lose your edits.",
      confirmLabel = "Overwrite",
      destructive = true,
      onConfirm = {
        scope.launch {
          val outcome = workspace.save(conflicted, force = true)
          DesktopTelemetry.capture(DesktopTelemetryEvent.EditorFileSaved(if (outcome == CodeWorkspace.SaveOutcome.Saved) "overwritten" else "failed"))
        }
      },
      onDismiss = { conflict = null },
    )
  }
}
