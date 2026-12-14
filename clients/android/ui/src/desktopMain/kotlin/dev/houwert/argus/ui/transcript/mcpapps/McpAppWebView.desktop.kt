package dev.houwert.argus.ui.transcript.mcpapps

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.kit.protocol.generated.McpAppResource
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.ui.web.BytesResource
import dev.houwert.argus.ui.web.CefBrowserView
import dev.houwert.argus.ui.web.PageRequests
import dev.houwert.argus.ui.web.WebEngine
import dev.houwert.argus.ui.web.WebEngineGate
import dev.houwert.argus.ui.web.rememberCefBrowser
import javax.swing.SwingUtilities
import javax.swing.Timer
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.browser.CefMessageRouter
import org.cef.browser.CefRendering
import org.cef.callback.CefQueryCallback
import org.cef.handler.CefLifeSpanHandlerAdapter
import org.cef.handler.CefLoadHandlerAdapter
import org.cef.handler.CefMessageRouterHandlerAdapter

/** Chromium serving the one document at [McpAppPage.URL]; the view's posts arrive over CEF's message router. */
@Composable
internal actual fun McpAppWebView(resource: McpAppResource, call: RemoteToolCall, dark: Boolean, onResize: (Double) -> Unit, modifier: Modifier) {
  val engine by WebEngine.state.collectAsState()
  // No engine on this machine: the card stands alone, as when the server is unreachable.
  if (engine is WebEngine.State.Failed) return
  val latestResize by rememberUpdatedState(onResize)
  val context = McpAppBridge.Context(dark, "desktop", System.getProperty("argus.version") ?: "0")
  val latestContext by rememberUpdatedState(context)
  val csp = remember(resource) { McpAppPage.csp(resource.connectDomains, resource.resourceDomains) }
  val document = remember(resource) {
    McpAppPage.document(
      resource.html, resource.connectDomains, resource.resourceDomains,
      McpAppPage.bridgeScript("(json) => window.cefQuery({ request: json, onSuccess: () => {}, onFailure: () => {} })"),
    ).toByteArray()
  }
  var session by remember { mutableStateOf<McpAppSession?>(null) }
  session?.context = context
  FollowCall(session, call)
  WebEngineGate(modifier) {
    val browser = rememberCefBrowser(resource.uri, resource.html) { client ->
      lateinit var view: CefBrowser
      val made = McpAppSession(call, latestContext, { latestResize(it) }) { script -> view.executeJavaScript(script, McpAppPage.URL, 0) }
      val router = CefMessageRouter.create()
      router.addHandler(
        object : CefMessageRouterHandlerAdapter() {
          override fun onQuery(browser: CefBrowser, frame: CefFrame, queryId: Long, request: String, persistent: Boolean, callback: CefQueryCallback): Boolean {
            SwingUtilities.invokeLater { made.receive(request) }
            callback.success("")
            return true
          }
        },
        true,
      )
      client.addMessageRouter(router)
      // The document from memory; everything else reaches only what its policy allows.
      client.addRequestHandler(
        PageRequests(
          answer = { url ->
            if (url == McpAppPage.URL) {
              BytesResource(200, "text/html", document, mapOf("Content-Security-Policy" to csp, "Cache-Control" to "no-store"))
            } else {
              null
            }
          },
          navigate = { url, _ -> url != McpAppPage.URL },
        ),
      )
      client.addLifeSpanHandler(
        object : CefLifeSpanHandlerAdapter() {
          override fun onBeforePopup(browser: CefBrowser, frame: CefFrame, targetUrl: String?, targetFrameName: String?): Boolean = true
        },
      )
      client.addLoadHandler(
        object : CefLoadHandlerAdapter() {
          override fun onLoadEnd(browser: CefBrowser, frame: CefFrame, httpStatusCode: Int) {
            if (!frame.isMain) return
            SwingUtilities.invokeLater { Timer(300) { made.loaded() }.apply { isRepeats = false }.start() }
          }
        },
      )
      client.createBrowser(McpAppPage.URL, CefRendering.DEFAULT, true).also {
        view = it
        session = made
      }
    }
    CefBrowserView(browser, modifier)
  }
}
