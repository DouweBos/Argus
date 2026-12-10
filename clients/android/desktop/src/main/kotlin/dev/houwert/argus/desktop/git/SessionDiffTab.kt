package dev.houwert.argus.desktop.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.screens.git.StackScopeItems
import dev.houwert.argus.core.git.SessionDiffScope
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.loadBranchStack
import dev.houwert.argus.core.stores.loadDiffForMode
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.kit.protocol.generated.SessionStack
import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.kit.util.DiffParser
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FileDiffCard
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The session's uncommitted changes beside its agent, each file opening in the git panel. A session
 * whose branch is a layer of a stack can switch to the whole stack or one layer.
 */
@Composable
internal fun SessionDiffTab(scope: RuntimeTabScope) {
  val sessionId = scope.sessionId ?: return
  val host = scope.context.host
  val sessions by host.sessionsByRepo.collectAsState()
  val layers = sessions.values.flatten().firstOrNull { it.id == sessionId }?.stackLayers
  var stack by remember(sessionId) { mutableStateOf<SessionStack?>(null) }
  var mode by remember(sessionId) { mutableStateOf(SessionDiffScope.Uncommitted.mode) }
  // An older host has no stacks: the menu just never shows.
  LaunchedEffect(sessionId, layers, mode) { stack = runCatching { host.loadBranchStack(sessionId) }.getOrNull() }
  val shown = stack?.let { mode } ?: SessionDiffScope.Uncommitted.mode
  Column(Modifier.fillMaxSize()) {
    stack?.let { DiffScopeMenu(shown, it) { picked -> mode = picked } }
    Box(Modifier.weight(1f).fillMaxWidth()) {
      if (shown == SessionDiffScope.Uncommitted.mode) UncommittedDiff(scope, sessionId) else StackDiff(host, sessionId, shown, scope)
    }
  }
}

@Composable
private fun DiffScopeMenu(mode: String, stack: SessionStack, onPick: (String) -> Unit) {
  val theme = ArgusTheme.colors
  var open by remember { mutableStateOf(false) }
  Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
    Box {
      Btn(SessionDiffScope.fromMode(mode, emptyList()).title, tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icon.chevronDown) { open = true }
      DropdownMenu(open, { open = false }, containerColor = theme.surface) {
        DropdownMenuItem({ Text(SessionDiffScope.Uncommitted.title, style = argusFont(14)) }, {
          open = false
          onPick(SessionDiffScope.Uncommitted.mode)
        })
        Text("Stack", Modifier.padding(horizontal = 12.dp, vertical = 6.dp), color = theme.textMuted, style = argusFont(12))
        StackScopeItems(stack) {
          open = false
          onPick(it)
        }
      }
    }
  }
}

@Composable
private fun UncommittedDiff(scope: RuntimeTabScope, sessionId: String) {
  val workspace = rememberGitWorkspace(scope.context.host, sessionId)
  val staged by workspace.staged.collectAsState()
  val unstaged by workspace.unstaged.collectAsState()
  val files = (staged.values + unstaged.values).distinctBy { it.displayPath }.sortedBy { it.displayPath }
  if (files.isEmpty()) {
    QuietEmptyState(Icon.check, "No uncommitted changes", Modifier.fillMaxSize())
    return
  }
  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Btn("Open in Git", tone = ButtonTone.Secondary, small = true, hugs = true) {
      scope.context.navigate(ArgusRoute.SessionGit(sessionId, GitRoute.Working))
    }
    DiffCards(scope, sessionId, files)
  }
}

/** The whole stack against its trunk, or one layer against the layer under it. */
@Composable
private fun StackDiff(host: HostStore, sessionId: String, mode: String, scope: RuntimeTabScope) {
  var files by remember(sessionId, mode) { mutableStateOf<List<DiffFile>?>(null) }
  var failure by remember(sessionId, mode) { mutableStateOf<String?>(null) }
  LaunchedEffect(sessionId, mode) {
    try {
      files = DiffParser.parse(host.loadDiffForMode(sessionId, mode).diff)
    } catch (e: Exception) {
      if (!HostStore.isQuiet(e)) failure = HostStore.describe(e)
    }
  }
  val loaded = files
  val error = failure
  when {
    loaded == null && error != null -> QuietEmptyState(Icon.warning, "Couldn't load changes", Modifier.fillMaxSize(), message = error)
    loaded == null -> Loading("Loading changes", Modifier.fillMaxSize())
    loaded.isEmpty() -> QuietEmptyState(Icon.check, "No changes", Modifier.fillMaxSize())
    else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      DiffCards(scope, sessionId, loaded)
    }
  }
}

@Composable
private fun DiffCards(scope: RuntimeTabScope, sessionId: String, files: List<DiffFile>) {
  for (file in files) {
    FileDiffCard(file, onViewFile = { line -> scope.context.navigate(ArgusRoute.SessionCode(sessionId, file.displayPath, line)) })
  }
}
