package dev.houwert.argus.ui.transcript.mcpapps

import android.annotation.SuppressLint
import android.graphics.Color
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import dev.houwert.argus.kit.protocol.generated.McpAppResource
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import java.io.ByteArrayInputStream

private const val INTERFACE = "argusMcpApp"

/** Android's WebView, the document answered by [WebViewClient.shouldInterceptRequest] at [McpAppPage.URL]. */
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
@Composable
internal actual fun McpAppWebView(resource: McpAppResource, call: RemoteToolCall, dark: Boolean, onResize: (Double) -> Unit, modifier: Modifier) {
  val context = LocalContext.current
  val version = remember {
    runCatching { context.packageManager.getPackageInfo(context.packageName, 0).versionName }.getOrNull() ?: "0"
  }
  val latestResize by rememberUpdatedState(onResize)
  val csp = remember(resource) { McpAppPage.csp(resource.connectDomains, resource.resourceDomains) }
  val document = remember(resource) {
    McpAppPage.document(
      resource.html, resource.connectDomains, resource.resourceDomains,
      McpAppPage.bridgeScript("(json) => window.$INTERFACE.post(json)"),
    ).toByteArray()
  }
  var session by remember { mutableStateOf<McpAppSession?>(null) }
  session?.context = McpAppBridge.Context(dark, "mobile", version)
  FollowCall(session, call)
  AndroidView(
    factory = { ctx ->
      WebView(ctx).apply {
        setBackgroundColor(Color.TRANSPARENT)
        isVerticalScrollBarEnabled = false
        settings.apply {
          javaScriptEnabled = true
          allowFileAccess = false
          allowContentAccess = false
          domStorageEnabled = false
          cacheMode = WebSettings.LOAD_NO_CACHE
          javaScriptCanOpenWindowsAutomatically = false
          setSupportMultipleWindows(false)
          setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        val view = this
        val made = McpAppSession(call, McpAppBridge.Context(dark, "mobile", version), { latestResize(it) }) { script ->
          view.evaluateJavascript(script, null)
        }
        session = made
        // Called on a WebView thread; the session lives on the main one.
        addJavascriptInterface(
          object {
            @JavascriptInterface
            fun post(json: String) {
              view.post { made.receive(json) }
            }
          },
          INTERFACE,
        )
        webChromeClient = WebChromeClient()
        webViewClient = object : WebViewClient() {
          override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (request.url.toString() != McpAppPage.URL) return null
            val headers = mapOf("Content-Security-Policy" to csp, "Cache-Control" to "no-store")
            return WebResourceResponse("text/html", "utf-8", 200, "OK", headers, ByteArrayInputStream(document))
          }

          /** The view stays on its one document; links don't leave it. */
          override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.isForMainFrame

          override fun onPageFinished(view: WebView, url: String?) {
            if (url == McpAppPage.URL) view.postDelayed({ made.loaded() }, 300)
          }
        }
        loadUrl(McpAppPage.URL)
      }
    },
    modifier = modifier,
    onRelease = { it.destroy() },
  )
}
