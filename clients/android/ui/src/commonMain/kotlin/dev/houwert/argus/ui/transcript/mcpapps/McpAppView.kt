package dev.houwert.argus.ui.transcript.mcpapps

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.mcpapps.McpAppLoader
import dev.houwert.argus.kit.protocol.generated.McpAppResource
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme

private const val INITIAL_HEIGHT = 240.0
private val HEIGHT_RANGE = 40.0..720.0

/** The app an MCP tool ships, under its call: loaded when the call is an MCP tool and the screen set a loader. */
@Composable
internal fun McpAppSlot(loader: McpAppLoader?, call: RemoteToolCall, pending: Boolean) {
  if (loader == null || !call.name.startsWith("mcp__") || pending || call.pendingPermission == true) return
  var resource by remember(loader, call.name) { mutableStateOf(loader.cached(call.name)) }
  LaunchedEffect(loader, call.name) { resource = loader.load(call.name) }
  resource?.let { McpAppView(it, call, Modifier.padding(top = 6.dp)) }
}

/** One MCP Apps view, display-only, at the height it reports within 40–720. */
@Composable
fun McpAppView(resource: McpAppResource, call: RemoteToolCall, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  key(resource.uri, resource.html) {
    var height by remember { mutableStateOf(INITIAL_HEIGHT) }
    val bordered = if (resource.prefersBorder != false) Modifier.border(1.dp, theme.borderSubtle, shape) else Modifier
    Box(
      modifier.fillMaxWidth().height(height.dp).clip(shape).then(bordered)
        .semantics { contentDescription = "App from the tool's MCP server" },
    ) {
      McpAppWebView(resource, call, theme.isDark, { height = it.coerceIn(HEIGHT_RANGE) }, Modifier.fillMaxWidth().height(height.dp))
    }
  }
}

/**
 * The platform's web view for one view: JavaScript on, nothing but [McpAppPage.URL] navigated to,
 * no new windows, the document served with its policy as a header too.
 */
@Composable
internal expect fun McpAppWebView(resource: McpAppResource, call: RemoteToolCall, dark: Boolean, onResize: (Double) -> Unit, modifier: Modifier)

/** Keeps [session] told about [call] as it runs. */
@Composable
internal fun FollowCall(session: McpAppSession?, call: RemoteToolCall) {
  LaunchedEffect(session, call) { session?.update(call) }
}
