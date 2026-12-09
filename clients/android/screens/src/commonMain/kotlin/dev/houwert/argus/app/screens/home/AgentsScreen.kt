package dev.houwert.argus.app.screens.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.grouping
import dev.houwert.argus.core.stores.groupingFlow
import dev.houwert.argus.core.stores.loadRecentAgents
import dev.houwert.argus.core.stores.renameAgent
import dev.houwert.argus.core.stores.stopAgent
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.TextPromptDialog
import dev.houwert.argus.ui.components.TopBarScreen
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.sessions.AgentStatusRow
import dev.houwert.argus.ui.sessions.agentsSummary
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/** `/agents`: every agent on the computer, across projects, the ones working or waiting on you first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AgentsScreen() {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  val host = app.host
  val theme = ArgusTheme.colors
  val grouping by host.groupingFlow.collectAsState(host.grouping)
  val loaded by host.recentAgentsLoaded.collectAsState()
  val connection by host.connection.collectAsState()
  val scope = rememberCoroutineScope()
  var refreshing by remember { mutableStateOf(false) }
  val agents = grouping.recentAgentsByActivity
  var renaming by remember { mutableStateOf<RemoteAgentStatus?>(null) }
  var stopping by remember { mutableStateOf<RemoteAgentStatus?>(null) }

  // Status events only reach agents this phone is subscribed to, so a list of every agent polls.
  LiveRefresh(connection == Transport.State.Ready, 5.seconds) { host.loadRecentAgents() }

  TopBarScreen("Agents") {
    when {
      agents.isEmpty() && !loaded -> Loading("Reading agents")
      agents.isEmpty() -> EmptyState(Icon.agent, "No agents", body = "Start one from a session to see it here.")
      else -> PullToRefreshBox(refreshing, { scope.launch { refreshing = true; host.loadRecentAgents(); refreshing = false } }) {
        LazyColumn(Modifier.fillMaxSize()) {
          item { Text(agentsSummary(agents), Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = theme.textSecondary, style = ArgusTheme.typography.footnote) }
          items(agents, key = { it.agentId }) { agent ->
            PressableRow(
              "Open ${Labels.agentName(agent)}", Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
              onClick = { router.push(Route.Agent(agent.agentId, Labels.agentName(agent))) },
              menu = { dismiss ->
                AgentsMenuItems(host, agent, dismiss, rename = { renaming = it }, shutDown = { stopping = it })
              },
            ) {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { AgentStatusRow(host, agent) }
                Icon(Icon.chevronRight, null, Modifier.size(12.dp), tint = theme.textMuted)
              }
            }
            HorizontalDivider(Modifier.padding(start = 34.dp), color = theme.borderSubtle)
          }
        }
      }
    }
  }

  renaming?.let { agent ->
    TextPromptDialog(
      title = "Rename agent", initial = agent.title ?: "", confirmLabel = "Rename",
      onConfirm = { title -> scope.launch { host.renameAgent(agent.agentId, title) } },
      onDismiss = { renaming = null },
    )
  }

  stopping?.let { agent ->
    ConfirmDialog(
      title = "Shut down this agent?",
      confirmLabel = "Shut down",
      message = if (agent.status == RemoteAgentStatusStatus.running)
        "It stops mid-turn and anything still queued for it is discarded."
      else "Its process ends and anything still queued for it is discarded.",
      destructive = true,
      onConfirm = { scope.launch { host.stopAgent(agent.agentId); host.loadRecentAgents() } },
      onDismiss = { stopping = null },
    )
  }
}

/** An agent's menu: copying its ID needs no grant; renaming and shutting it down need control. */
@Composable
private fun ColumnScope.AgentsMenuItems(
  host: HostStore,
  agent: RemoteAgentStatus,
  dismiss: () -> Unit,
  rename: (RemoteAgentStatus) -> Unit,
  shutDown: (RemoteAgentStatus) -> Unit,
) {
  val theme = ArgusTheme.colors
  val clipboard = LocalClipboardManager.current
  fun pick(action: TelemetryEvent.AgentsMenuAction, run: () -> Unit) {
    dismiss()
    Telemetry.capture(TelemetryEvent.AgentsMenuUsed(action))
    run()
  }
  if (host.hasControl) {
    DropdownMenuItem(
      { Text("Rename") }, { pick(TelemetryEvent.AgentsMenuAction.Rename) { rename(agent) } },
      leadingIcon = { Icon(Icon.pencil, null, tint = theme.textSecondary) },
    )
  }
  DropdownMenuItem(
    { Text("Copy agent ID") }, { pick(TelemetryEvent.AgentsMenuAction.CopyId) { clipboard.setText(AnnotatedString(agent.agentId)) } },
    leadingIcon = { Icon(Icon.copy, null, tint = theme.textSecondary) },
  )
  if (host.hasControl && agent.status != RemoteAgentStatusStatus.stopped) {
    DropdownMenuItem(
      { Text("Shut down", color = theme.error) }, { pick(TelemetryEvent.AgentsMenuAction.ShutDown) { shutDown(agent) } },
      leadingIcon = { Icon(Icon.stop, null, tint = theme.error) },
    )
  }
}
