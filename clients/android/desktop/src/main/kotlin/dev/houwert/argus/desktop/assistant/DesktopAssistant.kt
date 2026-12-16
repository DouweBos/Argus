package dev.houwert.argus.desktop.assistant

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.screens.assistant.AssistantChat
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.resetAssistant
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Hairline
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.launch

/** `/assistant`: the assistant's one chat, full window, with New Chat in its header. */
@Composable
fun DesktopAssistant(host: HostStore, openRun: (runId: String) -> Unit) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val opened by host.assistant.collectAsState()
  Column(Modifier.fillMaxSize()) {
    Row(
      Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(Icon.assistant, null, Modifier.size(16.dp), tint = theme.accent)
      Text("Argus Assistant", Modifier.weight(1f), color = theme.text, style = ArgusTheme.typography.headline)
      Btn("New Chat", tone = ButtonTone.Ghost, small = true, icon = Icon.compose, hugs = true, enabled = opened != null) {
        scope.launch { host.resetAssistant() }
      }
    }
    Hairline()
    AssistantChat(AssistantSurface.panel, Modifier.weight(1f), openRun)
  }
}
