package dev.houwert.argus.ui.transcript.mcpapps

import kotlinx.serialization.json.JsonPrimitive

/**
 * The document an MCP Apps view runs as: its own HTML with a Content Security Policy and the
 * bridge put first in its head, so the network reaches only what the server declared.
 */
object McpAppPage {
  /** The one URL the view is served at; nothing else is ever navigated to. */
  const val URL = "https://argus-mcp-app.invalid/index.html"

  /** A message the measuring script posts, outside the protocol's names. */
  internal const val CONTENT_HEIGHT = "argus/content-height"

  /**
   * Runs before the view's own scripts: the view posts to `window.parent`, which for a top-level
   * page is the page itself, so its posts go to Argus through [post] (a JS function taking a JSON
   * string) and Argus's replies arrive as `message` events from it.
   */
  fun bridgeScript(post: String): String = """
    (() => {
      const post = $post;
      window.__argusPost = post;
      window.postMessage = (message) => post(JSON.stringify(message));
      window.__argusDeliver = (json) =>
        window.dispatchEvent(new MessageEvent("message", { data: JSON.parse(json), source: window }));
    })();
  """.trimIndent()

  /** Hands [json] to the view as a `message` event. */
  fun deliverScript(json: String): String = "window.__argusDeliver && window.__argusDeliver(${JsonPrimitive(json)})"

  /** Posts the body's own height back, for a view that never reports its size; the document's never drops below the web view's. */
  const val MEASURE_SCRIPT = """
(() => { const s = getComputedStyle(document.body);
  const h = Math.ceil(document.body.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom));
  window.__argusPost && window.__argusPost(JSON.stringify({ jsonrpc: "2.0", method: "$CONTENT_HEIGHT", params: { height: h } })); })();
"""

  private val viewportMeta = Regex("""<meta[^>]+name=["']?viewport""", RegexOption.IGNORE_CASE)
  private val openTags = listOf(Regex("""<head(\s[^>]*)?>""", RegexOption.IGNORE_CASE), Regex("""<html(\s[^>]*)?>""", RegexOption.IGNORE_CASE))
  private val origin = Regex("""^(https?|wss?)://(\*\.)?[A-Za-z0-9.-]+(:\d{1,5})?$""")

  fun document(html: String, connectDomains: List<String>, resourceDomains: List<String>, bridge: String? = null): String {
    var head = "<meta http-equiv=\"Content-Security-Policy\" content=\"${csp(connectDomains, resourceDomains)}\">"
    // Without one, a phone lays the view out at desktop width and shrinks it.
    if (!viewportMeta.containsMatchIn(html)) head += "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
    if (bridge != null) head += "<script>$bridge</script>"
    for (tag in openTags) {
      val open = tag.find(html) ?: continue
      val end = open.range.last + 1
      return html.substring(0, end) + head + html.substring(end)
    }
    return head + html
  }

  fun csp(connect: List<String>, resources: List<String>): String {
    val res = origins(resources)
    val conn = origins(connect)
    fun list(base: String, extra: List<String>) = (listOf(base) + extra).joinToString(" ")
    return listOf(
      "default-src 'none'",
      list("script-src 'unsafe-inline' 'unsafe-eval' blob: data:", res),
      list("style-src 'unsafe-inline' data:", res),
      list("img-src data: blob:", res),
      list("font-src data:", res),
      list("media-src data: blob:", res),
      if (conn.isEmpty()) "connect-src 'none'" else list("connect-src", conn),
      "base-uri 'none'",
      "form-action 'none'",
    ).joinToString("; ")
  }

  // Plain origins only (`https://*.example.com:8443`); anything that could add a directive is dropped.
  internal fun origins(domains: List<String>): List<String> = domains.filter { origin.matches(it) }
}
