package dev.houwert.argus.desktop.runtime.terminal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.runtime.RuntimeTabs
import dev.houwert.argus.desktop.shell.PanelTabRef
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A terminal tab's strip title: the host terminal's own. */
fun terminalTitle(scope: RuntimeTabScope): String {
  val id = scope.arg?.takeUnless { PanelTabRef(RuntimeTabs.TERMINAL, it).isFresh } ?: return "Terminal"
  return RuntimeServices.of(scope.context.host).terminals.tab(id)?.title ?: "Terminal"
}

/**
 * One terminal tab. A fresh one (the "+" menu) makes its PTY and adopts it: the first in a session
 * reattaches the host's running terminals (or opens `.argus.json`'s), the rest open a new shell.
 */
@Composable
fun TerminalTab(scope: RuntimeTabScope) {
  val sessionId = scope.sessionId ?: return EmptyState(Icon.terminal, "No session", body = "Terminals run in a session's worktree.")
  val services = remember(scope.context.host) { RuntimeServices.of(scope.context.host) }
  val terminals = services.terminals
  val arg = scope.arg
  if (arg == null || PanelTabRef(RuntimeTabs.TERMINAL, arg).isFresh) {
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(arg) {
      val session = services.session(sessionId)
      val first = terminals.tabs(sessionId).isEmpty() && session != null
      if (first) terminals.open(sessionId, session!!.repoRoot)
      val tab = if (first) terminals.active(sessionId) else terminals.newShell(sessionId)
      if (tab == null) return@LaunchedEffect run { failed = true }
      scope.adopt(tab.id)
      // The others the host still runs get tabs of their own.
      if (first) terminals.tabs(sessionId).filter { it.id != tab.id }.forEach { scope.context.openRuntimeTab(RuntimeTabs.TERMINAL, it.id) }
    }
    val error by terminals.lastError.collectAsState()
    if (failed) EmptyState(Icon.warning, "Couldn't open a terminal", body = error ?: "The computer didn't start a shell.") else Loading("Opening terminal")
    return
  }

  val tabs by terminals.tabsBySession.collectAsState()
  val tab = tabs[sessionId].orEmpty().firstOrNull { it.id == arg }
  var seen by remember(arg) { mutableStateOf(false) }
  LaunchedEffect(tab != null) {
    if (tab != null) seen = true
    // A shell that exited closes its tab, as on the Mac.
    else if (seen) scope.close()
  }
  LaunchedEffect(arg) {
    if (tab == null) terminals.refresh(sessionId)
    terminals.select(arg, sessionId)
  }
  val theme = ArgusTheme.colors
  val session = services.session(sessionId)
  Column(Modifier.fillMaxSize()) {
    if (session != null) {
      RunControls(scope.context.host, terminals, session, Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) { started ->
        scope.context.openRuntimeTab(RuntimeTabs.TERMINAL, started.id)
      }
    }
    tab?.exitCode?.let { code ->
      Text(
        if (code == 0) "${tab.title} finished" else "${tab.title} exited with code $code",
        Modifier.fillMaxWidth().background(theme.bgSecondary).padding(horizontal = 10.dp, vertical = 4.dp),
        color = if (code == 0) theme.textMuted else theme.error,
        style = argusFont(12),
      )
    }
    Box(Modifier.weight(1f).fillMaxWidth()) {
      if (tab == null) Loading("Opening terminal") else TerminalSurface(terminals, arg, tab.title, Modifier.fillMaxSize())
    }
  }
}
