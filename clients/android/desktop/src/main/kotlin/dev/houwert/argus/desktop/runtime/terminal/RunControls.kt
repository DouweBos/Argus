package dev.houwert.argus.desktop.runtime.terminal

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.terminals.TerminalsStore
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.icons.Icon
import kotlinx.coroutines.launch

/**
 * The project's `.argus.json` run commands as buttons; pressing a running one stops it. A
 * `single_runtime` project asks before stopping another session's run. [onStarted] shows the run.
 */
@Composable
fun RunControls(host: HostStore, terminals: TerminalsStore, session: RemoteSession, modifier: Modifier = Modifier, onStarted: (TerminalsStore.Tab) -> Unit) {
  val scope = rememberCoroutineScope()
  val configs by terminals.configByRepo.collectAsState()
  val tabs by terminals.tabsBySession.collectAsState()
  val sessions by host.sessionsByRepo.collectAsState()
  var pending by remember { mutableStateOf<Pair<String, List<TerminalsStore.Conflict>>?>(null) }
  LaunchedEffect(session.repoRoot) { terminals.loadConfig(session.repoRoot) }
  val runs = configs[session.repoRoot]?.run.orEmpty()
  if (runs.isEmpty()) return

  fun start(title: String) {
    scope.launch { terminals.run(title, session.id)?.let(onStarted) }
  }

  fun toggle(title: String) {
    terminals.running(title, session.id)?.let { running ->
      scope.launch { terminals.stop(running.id) }
      return
    }
    if (configs[session.repoRoot]?.singleRuntime == true) {
      val siblings = sessions[session.repoRoot].orEmpty().map { it.id }.toSet()
      val conflicts = terminals.conflicts(session.id, siblings)
      if (conflicts.isNotEmpty()) return run { pending = title to conflicts }
    }
    start(title)
  }

  Row(
    modifier.horizontalScroll(rememberScrollState()),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    for (run in runs) {
      val running = tabs[session.id].orEmpty().any { it.runTitle == run.title && !it.exited }
      Btn(
        if (running) "Stop ${run.title}" else run.title,
        tone = if (running) ButtonTone.Secondary else ButtonTone.Primary,
        small = true,
        hugs = true,
        icon = if (running) Icon.stop else Icon.play,
        enabled = session.status.rawValue == "ready",
      ) { toggle(run.title) }
    }
  }

  pending?.let { (title, conflicts) ->
    val names = conflicts.joinToString(", ") { conflict ->
      val other = sessions[session.repoRoot].orEmpty().firstOrNull { it.id == conflict.sessionId }
      "${conflict.title} in ${other?.displayName ?: other?.branch ?: "another session"}"
    }
    ConfirmDialog(
      title = "Another runtime is running",
      confirmLabel = "Stop Other and Run",
      destructive = true,
      message = "This project allows one runtime at a time. Still running: $names. Stop ${if (conflicts.size == 1) "it" else "them"} and start $title here?",
      onConfirm = {
        scope.launch {
          terminals.stopAndWait(conflicts.map { it.terminalId })
          start(title)
        }
      },
      onDismiss = { pending = null },
    )
  }
}
