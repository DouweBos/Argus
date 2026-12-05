package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogWindow
import androidx.compose.ui.window.rememberDialogState
import dev.datlag.kcef.KCEFBrowser
import dev.houwert.argus.kit.util.ArtifactLink
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.web.CefBrowserView
import dev.houwert.argus.ui.web.WebEngineGate
import dev.houwert.argus.ui.web.rememberCefBrowser
import java.net.URI
import javax.swing.SwingUtilities
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.browser.CefRendering
import org.cef.handler.CefLifeSpanHandlerAdapter
import org.cef.handler.CefLoadHandler
import org.cef.handler.CefLoadHandlerAdapter

/** One Artifact page's browser and what the bar above it reads. Cookies persist, so a claude.ai sign-in lasts. */
@Stable
private class ArtifactPage(val url: String) {
  var isLoading by mutableStateOf(false)
  var failure by mutableStateOf<String?>(null)
  var browser: KCEFBrowser? = null

  fun reload() {
    failure = null
    browser?.reload()
  }
}

/** The artifact in a window of its own beside the main one, as the phone shows it in a sheet. */
@Composable
internal actual fun ArtifactSheet(link: ArtifactLink, onDismiss: () -> Unit) {
  DialogWindow(onDismiss, rememberDialogState(size = DpSize(1100.dp, 800.dp)), title = link.title) {
    ArtifactViewer(link, Modifier.fillMaxSize(), onClose = onDismiss)
  }
}

/** An Artifact as the agent published it: a slim bar (title, reload, open in the browser) over the live page. */
@Composable
fun ArtifactViewer(link: ArtifactLink, modifier: Modifier = Modifier, onClose: (() -> Unit)? = null) {
  val theme = ArgusTheme.colors
  val uri = LocalUriHandler.current
  val page = remember(link.url) { ArtifactPage(link.url) }
  Column(modifier.background(theme.bg)) {
    Row(
      Modifier.fillMaxWidth().height(44.dp).padding(horizontal = 10.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(Icon.artifact, null, Modifier.size(13.dp), tint = theme.accent)
      Text(link.title, Modifier.weight(1f, fill = false), color = theme.text, style = argusFont(13, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (page.isLoading) CircularProgressIndicator(Modifier.size(12.dp), color = theme.textMuted, strokeWidth = 1.5.dp)
      Box(Modifier.weight(1f))
      IconBtn(Icon.refresh, "Reload", size = 16.dp) { page.reload() }
      IconBtn(Icon.openExternal, "Open in Browser", size = 16.dp) { runCatching { uri.openUri(link.url) } }
      if (onClose != null) IconBtn(Icon.close, "Close", size = 16.dp, onClick = onClose)
    }
    Box(Modifier.fillMaxWidth().height(0.5.dp).background(theme.border))
    Box(Modifier.weight(1f).fillMaxWidth()) {
      val failure = page.failure
      if (failure != null) {
        EmptyState(Icon.warning, "Couldn't load the artifact", Modifier.fillMaxSize(), body = failure) {
          Btn("Try Again", tone = ButtonTone.Secondary, hugs = true) { page.reload() }
        }
      } else {
        WebEngineGate(Modifier.fillMaxSize()) { ArtifactBrowser(page) { runCatching { uri.openUri(it) } } }
      }
    }
  }
}

@Composable
private fun ArtifactBrowser(page: ArtifactPage, openExternal: (String) -> Unit) {
  val browser = rememberCefBrowser(page) { client ->
    client.addLoadHandler(
      object : CefLoadHandlerAdapter() {
        override fun onLoadingStateChange(browser: CefBrowser, isLoading: Boolean, canGoBack: Boolean, canGoForward: Boolean) {
          SwingUtilities.invokeLater { page.isLoading = isLoading }
        }

        override fun onLoadError(browser: CefBrowser, frame: CefFrame, errorCode: CefLoadHandler.ErrorCode, errorText: String?, failedUrl: String?) {
          if (!frame.isMain || errorCode == CefLoadHandler.ErrorCode.ERR_ABORTED) return
          SwingUtilities.invokeLater { page.failure = errorText?.takeIf { it.isNotBlank() } ?: "The page didn't load." }
        }
      },
    )
    // A popup: sign-in opens in its own window, anything else goes to the browser. Sign-in popups
    // report back to the page that opened them, so loading them in place loses the opener.
    client.addLifeSpanHandler(
      object : CefLifeSpanHandlerAdapter() {
        override fun onBeforePopup(browser: CefBrowser, frame: CefFrame, targetUrl: String?, targetFrameName: String?): Boolean {
          val url = targetUrl?.takeIf { it.isNotBlank() && it != "about:blank" } ?: return false
          val host = runCatching { URI(url).host }.getOrNull()
          if (isSignInHost(host)) return false
          SwingUtilities.invokeLater { openExternal(url) }
          return true
        }
      },
    )
    client.createBrowser(page.url, CefRendering.DEFAULT, false).also { page.browser = it }
  }
  CefBrowserView(browser, Modifier.fillMaxSize())
}
