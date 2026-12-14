package dev.houwert.argus.ui.gallery

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import dev.houwert.argus.core.mcpapps.McpAppLoader
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.McpAppResource
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.ToolCallCard
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import kotlinx.serialization.json.JsonPrimitive

/** `transcript/mcp-app`: a finished MCP tool call with the app its server ships under it. */
@Composable
internal fun McpAppStory(host: HostStore, agentKey: String) {
  val scope = rememberCoroutineScope()
  val env = remember(host) {
    TranscriptEnvironment(host, agentKey, scope = scope, mcpApps = McpAppLoader(scope) { McpAppFixtures.resource })
  }
  CompositionLocalProvider(LocalTranscript provides env) {
    Story("MCP app") { ToolCallCard(McpAppFixtures.call) }
  }
}

/** The iOS gallery's `GalleryFixtures+McpApps`: a bar chart of build times. */
internal object McpAppFixtures {
  val call = RemoteToolCall(
    "m1", "mcp__charts__bar_chart", mapOf("title" to JsonPrimitive("Build time by package"), "unit" to JsonPrimitive("s")),
    resultBlocks = listOf(
      RemoteToolResultBlock.Text(
        RemoteToolResultBlockText(
          "text",
          """{"series":[{"label":"host","value":42},{"label":"peacock","value":18},{"label":"argus-web","value":31},{"label":"gateway","value":9}]}""",
        ),
      ),
    ),
    status = RemoteToolCallStatus.done,
  )

  /** It speaks the MCP Apps handshake in plain script, so the story shows the bridge working end to end. */
  val resource = McpAppResource("ui://charts/bar.html", HTML, emptyList(), emptyList(), prefersBorder = true)

  private const val HTML = """<!doctype html>
<html><head><meta charset="utf-8"><style>
:root { --fg: #1d1d1f; --muted: #6e6e73; --bar: #0a84ff; }
.dark { --fg: #f5f5f7; --muted: #98989d; --bar: #64d2ff; }
body { margin: 0; padding: 14px 16px; font: 12px -apple-system, system-ui, sans-serif; color: var(--fg); }
h3 { margin: 0 0 10px; font-size: 13px; }
.row { display: flex; align-items: center; gap: 10px; margin: 7px 0; }
.label { width: 84px; color: var(--muted); }
.bar { height: 14px; border-radius: 3px; background: var(--bar); }
.value { color: var(--muted); font-variant-numeric: tabular-nums; }
</style></head>
<body><h3 id="title">Waiting for the tool</h3><div id="rows"></div>
<script>
let next = 1; let unit = ""; const pending = {};
const send = (m) => window.parent.postMessage(m, "*");
const request = (method, params) => new Promise((resolve) => {
  const id = next++; pending[id] = resolve; send({ jsonrpc: "2.0", id, method, params });
});
const resize = () => send({ jsonrpc: "2.0", method: "ui/notifications/size-changed",
  params: { width: document.body.scrollWidth, height: Math.ceil(document.body.getBoundingClientRect().height) } });
window.addEventListener("message", (event) => {
  const m = event.data;
  if (!m || m.jsonrpc !== "2.0") return;
  if (m.id !== undefined && pending[m.id]) { pending[m.id](m.result); delete pending[m.id]; return; }
  if (m.method === "ui/notifications/tool-input") {
    document.getElementById("title").textContent = m.params.arguments.title;
    unit = m.params.arguments.unit || "";
  }
  if (m.method === "ui/notifications/tool-result") {
    const series = (m.params.structuredContent || {}).series || [];
    const max = Math.max(...series.map((s) => s.value), 1);
    document.getElementById("rows").innerHTML = series.map((s) =>
      `<div class="row"><span class="label">${'$'}{s.label}</span>` +
      `<span class="bar" style="width:${'$'}{Math.round((s.value / max) * 60)}%"></span>` +
      `<span class="value">${'$'}{s.value}${'$'}{unit}</span></div>`).join("");
    resize();
  }
});
request("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "charts", version: "1.0" }, appCapabilities: {} })
  .then((result) => {
    if (result && result.hostContext && result.hostContext.theme === "dark") document.documentElement.classList.add("dark");
    send({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
    resize();
  });
</script></body></html>"""
}
