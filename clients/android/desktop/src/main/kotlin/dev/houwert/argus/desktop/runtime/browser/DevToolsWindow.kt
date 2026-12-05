package dev.houwert.argus.desktop.runtime.browser

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.rememberWindowState
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.web.CefBrowserView
import dev.houwert.argus.ui.web.WebEngineGate
import dev.houwert.argus.ui.web.rememberCefBrowser
import org.cef.browser.CefRendering

/**
 * The session browser's DevTools in a window of their own: Chromium serves the frontend on its
 * loopback debugging port, so an embedded web view is all it takes. One window per session.
 */
object DevToolsWindows {
  private class Open(val url: String, val title: String)

  private val open = mutableStateMapOf<String, Open>()

  fun show(sessionId: String, url: String, title: String) {
    open[sessionId] = Open(url, title)
  }

  /** Composed once by the app, beside its main window. */
  @Composable
  fun Windows() {
    for ((sessionId, window) in open.toMap()) {
      Window(
        onCloseRequest = { open.remove(sessionId) },
        state = rememberWindowState(size = DpSize(1000.dp, 640.dp)),
        title = "DevTools: ${window.title}",
      ) {
        ArgusTheme {
          WebEngineGate {
            val browser = rememberCefBrowser(window.url) { client -> client.createBrowser(window.url, CefRendering.DEFAULT, false) }
            CefBrowserView(browser)
          }
        }
      }
    }
  }
}
