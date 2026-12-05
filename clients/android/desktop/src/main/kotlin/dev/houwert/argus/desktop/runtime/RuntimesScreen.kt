package dev.houwert.argus.desktop.runtime

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.terminals.TerminalsStore
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.ui.components.AccentLink
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.TopBarScreen
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** The ports among a run's workspace variables, e.g. `PORT=8085`; each opens on this computer's localhost. */
fun ports(env: List<Pair<String, String>>): List<Int> =
  env.mapNotNull { (name, value) -> value.toIntOrNull()?.takeIf { name.uppercase().endsWith("PORT") && it in 1..65535 } }.distinct()

/**
 * `/runtimes`: every session's run commands, running ones first, to start, stop or open. The host
 * runs on this computer, so a run's ports are already on localhost; there's nothing to forward.
 */
@Composable
fun RuntimesScreen(context: ShellContext) {
  val host = context.host
  val services = remember(host) { RuntimeServices.of(host) }
  val terminals = services.terminals
  val projects by host.projects.collectAsState()
  val sessions by host.sessionsByRepo.collectAsState()
  val configs by terminals.configByRepo.collectAsState()
  val tabs by terminals.tabsBySession.collectAsState()
  val scope = rememberCoroutineScope()
  LaunchedEffect(projects, sessions.keys) {
    for (project in projects) {
      terminals.loadConfig(project.repoRoot)
      sessions[project.repoRoot].orEmpty().forEach { terminals.refresh(it.id) }
    }
  }
  val withRuns = projects.filter { configs[it.repoRoot]?.run.orEmpty().isNotEmpty() }
  TopBarScreen("Runtimes") {
    if (withRuns.isEmpty()) {
      EmptyState(Icon.runtimes, "No run commands", Modifier.fillMaxSize(), body = "Add run commands to a project's settings to start its dev servers from here.")
      return@TopBarScreen
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
      items(withRuns, key = { it.repoRoot }) { project ->
        val runs = configs[project.repoRoot]?.run.orEmpty()
        val projectSessions = sessions[project.repoRoot].orEmpty()
          .sortedByDescending { session -> tabs[session.id].orEmpty().any { it.isRun && !it.exited } }
        ListSection(header = project.name) {
          for (session in projectSessions) {
            for (run in runs) {
              val tab = tabs[session.id].orEmpty().firstOrNull { it.runTitle == run.title }
              RunRow(context, terminals, session.id, session.displayName ?: session.branch, run.title, tab) { action ->
                scope.launch {
                  when (action) {
                    RunAction.Run -> terminals.run(run.title, session.id)?.let { started ->
                      context.navigate(ArgusRoute.Session(session.id))
                      context.openRuntimeTab(RuntimeTabs.TERMINAL, started.id)
                    }
                    RunAction.Stop -> tab?.let { terminals.stop(it.id) }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}

private enum class RunAction { Run, Stop }

@Composable
private fun RunRow(
  context: ShellContext,
  terminals: TerminalsStore,
  sessionId: String,
  sessionName: String,
  title: String,
  tab: TerminalsStore.Tab?,
  act: (RunAction) -> Unit,
) {
  val running = tab != null && !tab.exited
  val status = when {
    running -> "Running"
    tab?.exitCode != null && tab.exitCode != 0 -> "Exited with code ${tab.exitCode}"
    else -> null
  }
  ListRow(
    title,
    subtitle = listOfNotNull(sessionName, status).joinToString(" · "),
    icon = if (running) Icon.play else Icon.runtimes,
    tone = if (running) Tone.Success else null,
    chevron = false,
    onClick = tab?.let { { context.navigate(ArgusRoute.Session(sessionId)); context.openRuntimeTab(RuntimeTabs.TERMINAL, it.id) } },
    trailing = {
      if (running) {
        for (port in ports(tab!!.workspaceEnv)) AccentLink("localhost:$port", size = 13) { context.openExternal("http://localhost:$port") }
      }
      Btn(if (running) "Stop" else "Run", tone = if (running) ButtonTone.Secondary else ButtonTone.Primary, small = true, hugs = true) {
        act(if (running) RunAction.Stop else RunAction.Run)
      }
    },
  )
}
