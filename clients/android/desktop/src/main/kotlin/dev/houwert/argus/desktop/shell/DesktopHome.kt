package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.assistant.AssistantAskBar
import dev.houwert.argus.ui.components.ActionTile
import dev.houwert.argus.ui.components.ActionTiles
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/** Home off any session: what to start, and the agents that ran last. */
@Composable
fun DesktopHome(model: DesktopModel) {
  val theme = ArgusTheme.colors
  val host = model.host
  val connection by host.connection.collectAsState()
  val loaded by host.projectsLoaded.collectAsState()
  val projects by host.projects.collectAsState()
  val recent by host.recentAgents.collectAsState()
  when {
    connection != Transport.State.Ready && !loaded -> Loading("Connecting to Argus")
    loaded && projects.isEmpty() -> EmptyState(
      Icon.projects, "Add your first project",
      body = "Argus works in your git repositories: each session gets its own worktree, agents and terminals.",
    ) {
      Btn("Set Up Argus", hugs = true) { model.navigate(ArgusRoute.Onboarding) }
      Btn("Clone Repository", tone = dev.houwert.argus.ui.components.ButtonTone.Ghost, hugs = true) { model.navigate(ArgusRoute.CloneRepository) }
    }
    else -> Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), contentAlignment = Alignment.TopCenter) {
      Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        Text("Home", color = theme.text, style = ArgusTheme.typography.title2)
        AssistantAskBar(
          Modifier.fillMaxWidth(),
          placeholder = "Ask Argus to change a setting or find something",
          shortcut = DesktopShortcut.Assistant.hint,
        ) { question -> model.askAssistant(question, AssistantSurface.home) }
        ActionTiles(
          listOf(
            ActionTile("New Session", Icon.compose) { model.showNewSession(null) },
            ActionTile("Quick Run", Icon.play) { model.navigate(ArgusRoute.QuickRun()) },
            ActionTile("Inbox", Icon.inbox) { model.navigate(ArgusRoute.Inbox()) },
          ),
        )
        val latest = recent.sortedByDescending { it.lastActivityAt ?: 0.0 }.take(8)
        if (latest.isNotEmpty()) {
          ListSection(header = "Recent agents") {
            for (agent in latest) {
              ListRow(
                Labels.agentName(agent),
                subtitle = host.session(agent.sessionId)?.let { it.displayName ?: it.branch },
                icon = Icon.agent,
                chevron = false,
                onClick = { model.navigate(ArgusRoute.Session(agent.sessionId, agent.agentId)) },
              )
            }
          }
        }
      }
    }
  }
}
