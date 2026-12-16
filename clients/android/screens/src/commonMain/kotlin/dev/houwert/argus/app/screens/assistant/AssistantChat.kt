package dev.houwert.argus.app.screens.assistant

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.screens.session.captureComposerInput
import dev.houwert.argus.core.stores.loadAgentStatus
import dev.houwert.argus.core.stores.openAssistant
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.ui.assistant.AssistantGreeting
import dev.houwert.argus.ui.assistant.AssistantOpenFailed
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.composer.ChatInputView
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.transcript.AgentTranscript
import kotlinx.coroutines.launch

/**
 * The assistant's one chat: its transcript with change cards and the composer, opened once the host is ready.
 * The phone's sheet and the desktop's `/assistant` both show this.
 */
@Composable
fun AssistantChat(surface: AssistantSurface, modifier: Modifier = Modifier, openRun: (runId: String) -> Unit) {
  val app = LocalAppStore.current
  val host = app.host
  val opened by host.assistant.collectAsState()
  val openError by host.assistantOpenError.collectAsState()
  val scope = rememberCoroutineScope()
  val connection by host.connection.collectAsState()
  val capabilities by host.capabilities.collectAsState()
  val hasControl = "control" in capabilities
  val ready = connection == Transport.State.Ready

  LaunchedEffect(ready, hasControl) {
    if (ready && hasControl && host.assistant.value == null) host.openAssistant(surface)
  }

  Column(modifier) {
    val current = opened
    when {
      !hasControl -> EmptyState(Icon.assistant, "Needs control", body = "This device can watch but not change settings on this computer.")
      current == null && openError != null -> AssistantOpenFailed(openError.orEmpty()) {
        scope.launch { host.openAssistant(surface) }
      }
      current == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading("Opening the assistant") }
      else -> key(current.agentId) {
        LaunchedEffect(Unit) { host.loadAgentStatus(current.agentId) }
        AgentTranscript(
          host = host,
          agentKey = current.agentId,
          modifier = Modifier.weight(1f),
          senderName = "Assistant",
          openAutomationRun = { _, runId -> openRun(runId) },
          emptyState = { AssistantGreeting() },
        )
        ChatInputView(
          host, current.agentId, current.sessionId,
          preferences = app.preferences,
          onAffordance = ::captureComposerInput,
        )
      }
    }
  }
}
