package dev.houwert.argus.app.screens.assistant

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.stores.resetAssistant
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.TitleBar
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.launch

/** `/assistant`: the assistant's chat in a sheet, its transcript with change cards and the composer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AssistantSheet(onDismiss: () -> Unit) {
  val host = LocalAppStore.current.host
  val router = LocalRouter.current
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val opened by host.assistant.collectAsState()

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
      AssistantChat(AssistantSurface.panel, Modifier.weight(1f)) { runId ->
        onDismiss()
        router.push(Route.Run(runId, "Run"))
      }
    }
  }
}
