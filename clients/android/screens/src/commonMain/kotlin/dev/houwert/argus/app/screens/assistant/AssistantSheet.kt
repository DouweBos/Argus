package dev.houwert.argus.app.screens.assistant

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.session.captureComposerInput
import dev.houwert.argus.core.stores.loadAgentStatus
import dev.houwert.argus.core.stores.openAssistant
import dev.houwert.argus.core.stores.resetAssistant
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.TitleBar
import dev.houwert.argus.ui.composer.ChatInputView
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.AgentTranscript
import kotlinx.coroutines.launch

/** `/assistant`: the assistant's chat in a sheet, its transcript with change cards and the composer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AssistantSheet(onDismiss: () -> Unit) {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  val host = app.host
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val opened by host.assistant.collectAsState()
  val connection by host.connection.collectAsState()
  val capabilities by host.capabilities.collectAsState()
  val hasControl = "control" in capabilities
  val ready = connection == Transport.State.Ready

  LaunchedEffect(ready, hasControl) {
    if (ready && hasControl && host.assistant.value == null) host.openAssistant(AssistantSurface.panel)
  }

  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    containerColor = theme.bg,
    contentColor = theme.text,
  ) {
    Column(Modifier.fillMaxSize().imePadding()) {
      TitleBar(
        "Argus Assistant",
        actions = {
          IconBtn(Icon.compose, "New chat", enabled = opened != null) { scope.launch { host.resetAssistant() } }
          IconBtn(Icon.close, "Done", onClick = onDismiss)
        },
      )
      val current = opened
      when {
        !hasControl -> EmptyState(Icon.assistant, "Needs control", body = "This device can watch but not change settings on this computer.")
        current == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading("Opening the assistant") }
        else -> key(current.agentId) {
          LaunchedEffect(Unit) { host.loadAgentStatus(current.agentId) }
          AgentTranscript(
            host = host,
            agentKey = current.agentId,
            modifier = Modifier.weight(1f),
            senderName = "Assistant",
            openAutomationRun = { _, runId ->
              onDismiss()
              router.push(Route.Run(runId, "Run"))
            },
            emptyState = {
              EmptyState(Icon.assistant, "Ask Argus", body = "Change a setting, ask how something works, or find a screen.")
            },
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
}
