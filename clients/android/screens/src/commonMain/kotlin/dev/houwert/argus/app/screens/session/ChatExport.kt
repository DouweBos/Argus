package dev.houwert.argus.app.screens.session

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.core.stores.ChatExportFormat
import dev.houwert.argus.core.stores.ChatFile
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.exportChat
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** How the platform hands a chat over: Android's share sheet, the desktop's save dialog. */
class ChatExporter(
  val label: String,
  val icon: ImageVector,
  val failureTitle: String,
  /** Asks the host for the chat through [fetch], in the format it wants, and hands it over. Throws on failure. */
  val export: suspend (fetch: suspend (ChatExportFormat) -> ChatFile) -> Unit,
)

/** Null where the app around the screens has no way to export (the menu item stays hidden). */
val LocalChatExporter = staticCompositionLocalOf<ChatExporter?> { null }

/** One export at a time, from a screen: a progress dialog while the host renders, the failure as a notice. */
class ChatExport internal constructor(private val host: HostStore, private val scope: CoroutineScope, val exporter: ChatExporter) {
  internal var fetching by mutableStateOf(false)
  internal var failure by mutableStateOf<String?>(null)

  /** An open tab by [agentId], a saved chat by [repoRoot] and [historyId]. */
  fun start(agentId: String? = null, repoRoot: String? = null, historyId: String? = null) {
    if (fetching) return
    scope.launch {
      try {
        exporter.export { format ->
          fetching = true
          try { host.exportChat(agentId, repoRoot, historyId, format) } finally { fetching = false }
        }
      } catch (e: Exception) {
        if (!HostStore.isCancellation(e)) failure = HostStore.describe(e)
      }
    }
  }
}

@Composable
fun rememberChatExport(): ChatExport? {
  val exporter = LocalChatExporter.current ?: return null
  val host = LocalAppStore.current.host
  val scope = rememberCoroutineScope()
  return remember(exporter, host, scope) { ChatExport(host, scope, exporter) }
}

/** The export's progress and failure; place it once in the screen that calls [ChatExport.start]. */
@Composable
fun ChatExportStatus(export: ChatExport?) {
  export ?: return
  val theme = ArgusTheme.colors
  if (export.fetching) {
    Dialog(onDismissRequest = {}, properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false)) {
      Surface(color = theme.bgSecondary, shape = RoundedCornerShape(ArgusMetrics.radius)) {
        Row(Modifier.padding(20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
          CircularProgressIndicator(Modifier.size(18.dp), color = theme.textMuted, strokeWidth = 2.dp)
          Text("Preparing the chat", color = theme.text)
        }
      }
    }
  }
  export.failure?.let { NoticeDialog(export.exporter.failureTitle, it) { export.failure = null } }
}
