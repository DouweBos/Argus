import Foundation

extension GalleryFixtures {
  /// A finished call to an MCP tool that ships an app: a bar chart of build times.
  public static var mcpAppCall: RemoteToolCall {
    let raw = call(
      "m1", "mcp__charts__bar_chart", ["title": "Build time by package", "unit": "s"],
      output: #"{"series":[{"label":"host","value":42},{"label":"peacock","value":18},{"label":"argus-web","value":31},{"label":"gateway","value":9}]}"#
    )
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(GalleryJSON.encode(raw).utf8))
  }

  /// The chart's view, as its server would answer `resources/read`. It speaks the MCP Apps
  /// handshake in plain script, so the story shows the bridge working end to end.
  public static let mcpAppResource = ArgusProtocol.McpAppResource(
    uri: "ui://charts/bar.html", html: mcpAppHTML, connectDomains: [], resourceDomains: [], prefersBorder: true)

  private static let mcpAppHTML = """
    <!doctype html>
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
          `<div class="row"><span class="label">${s.label}</span>` +
          `<span class="bar" style="width:${Math.round((s.value / max) * 60)}%"></span>` +
          `<span class="value">${s.value}${unit}</span></div>`).join("");
        resize();
      }
    });
    request("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "charts", version: "1.0" }, appCapabilities: {} })
      .then((result) => {
        if (result && result.hostContext && result.hostContext.theme === "dark") document.documentElement.classList.add("dark");
        send({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
        resize();
      });
    </script></body></html>
    """
}
