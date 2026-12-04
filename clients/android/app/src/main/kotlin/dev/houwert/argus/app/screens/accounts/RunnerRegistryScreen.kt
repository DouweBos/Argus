package dev.houwert.argus.app.screens.accounts

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.core.settings.RunnerRegistryAction
import dev.houwert.argus.core.settings.RunnerRegistrySections
import dev.houwert.argus.core.settings.retriesUpdate
import dev.houwert.argus.core.stores.addRegistryRunner
import dev.houwert.argus.core.stores.loadRunnerRegistry
import dev.houwert.argus.core.stores.removeRegistryRunner
import dev.houwert.argus.core.stores.updateRegistryRunner
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.LoadPhaseBox
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.settings.RunnerRegistryGroups
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.seconds

/** Agents from the ACP Registry, added as runners on the computer. Monitor-only clients browse without buttons. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RunnerRegistryScreen() {
  val host = LocalAppStore.current.host
  val listing by host.runnerRegistry.collectAsState()
  val error by host.runnerRegistryError.collectAsState()
  val connection by host.connection.collectAsState()
  val capabilities by host.capabilities.collectAsState()
  val canManage = "control" in capabilities
  val scope = rememberCoroutineScope()
  var query by rememberSaveable { mutableStateOf("") }
  var refreshing by remember { mutableStateOf(false) }
  var busy by remember { mutableStateOf(emptySet<String>()) }
  val sections = RunnerRegistrySections(listing?.agents.orEmpty(), query)

  LaunchedEffect(connection) { if (connection == Transport.State.Ready) host.loadRunnerRegistry() }
  // A binary finishes installing on the computer after the request returns.
  LiveRefresh(enabled = connection == Transport.State.Ready && sections.anyInstalling, interval = 2.seconds) { host.loadRunnerRegistry() }

  fun act(agent: RunnerRegistryAgent, action: RunnerRegistryAction) {
    busy = busy + agent.id
    scope.launch {
      when (action) {
        RunnerRegistryAction.Add -> host.addRegistryRunner(agent.id)
        RunnerRegistryAction.Update -> host.updateRegistryRunner(agent.id)
        RunnerRegistryAction.Retry -> if (agent.retriesUpdate) host.updateRegistryRunner(agent.id) else host.addRegistryRunner(agent.id)
        RunnerRegistryAction.Remove -> host.removeRegistryRunner(agent.id)
        RunnerRegistryAction.Installing, RunnerRegistryAction.Unavailable -> Unit
      }
      busy = busy - agent.id
    }
  }

  AppScreen("ACP Registry") {
    PullToRefreshBox(
      refreshing,
      onRefresh = {
        refreshing = true
        scope.launch {
          host.loadRunnerRegistry(refresh = true)
          refreshing = false
        }
      },
      Modifier.fillMaxSize(),
    ) {
      LoadPhaseBox(
        loaded = listing != null, error = if (listing == null) error else null,
        isEmpty = listing?.agents.isNullOrEmpty(), modifier = Modifier.fillMaxSize(),
        loadingLabel = "Reading the registry", failedTitle = "ACP Registry unavailable",
        onRetry = { scope.launch { host.loadRunnerRegistry(refresh = true) } },
        empty = { EmptyState(Icon.agent, "No agents", body = "The ACP Registry lists no agents right now.") },
      ) {
        SettingsPage {
          ThemedTextField(query, { query = it }, "Search the registry", input = TextInput.Code)
          RunnerRegistryGroups(
            sections, offline = listing?.offline == true, canManage = canManage, searching = query.isNotBlank(),
            busy = busy, onAction = ::act,
          )
        }
      }
    }
  }
}
