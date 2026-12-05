package dev.houwert.argus.ui.transcript

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.os.Message
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.kit.util.ArtifactLink
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** One Artifact page's web view and what the chrome around it reads. Cookies persist, so a claude.ai sign-in lasts. */
@Stable
class ArtifactPage(val url: String) {
  var isLoading by mutableStateOf(false)
    internal set
  var failure by mutableStateOf<String?>(null)
    internal set
  internal var webView: WebView? = null
  /** A sign-in window the page opened (Google's, say), shown over it until it closes itself. */
  internal var popup by mutableStateOf<WebView?>(null)

  fun reload() {
    failure = null
    val view = webView ?: return
    if (view.url == null) view.loadUrl(url) else view.reload()
  }
}

/**
 * An Artifact as the agent published it: a slim bar (title, reload, open in the browser) over the
 * live page. [onClose] is the sheet's close button.
 */
@Composable
fun ArtifactViewer(link: ArtifactLink, modifier: Modifier = Modifier, onClose: (() -> Unit)? = null) {
  val theme = ArgusTheme.colors
  val uri = LocalUriHandler.current
  val page = remember(link.url) { ArtifactPage(link.url) }
  Column(modifier.background(theme.bg)) {
    Row(
      Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 10.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(Icon.artifact, null, Modifier.size(13.dp), tint = theme.accent)
      Text(link.title, Modifier.weight(1f, fill = false), color = theme.text, style = argusFont(13, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (page.isLoading) CircularProgressIndicator(Modifier.size(12.dp), color = theme.textMuted, strokeWidth = 1.5.dp)
      Box(Modifier.weight(1f))
      IconBtn(Icon.refresh, "Reload", size = 17.dp) { page.reload() }
      IconBtn(Icon.openExternal, "Open in Browser", size = 17.dp) { runCatching { uri.openUri(link.url) } }
      if (onClose != null) IconBtn(Icon.close, "Close", size = 17.dp, onClick = onClose)
    }
    Box(Modifier.fillMaxWidth().height(0.5.dp).background(theme.border))
    Box(Modifier.weight(1f).fillMaxWidth()) {
      ArtifactWebView(page) { runCatching { uri.openUri(it) } }
      page.popup?.let { popup -> SignInPopup(popup) { page.closePopup() } }
      val failure = page.failure
      if (failure != null) {
        Box(Modifier.fillMaxSize().background(theme.bg)) {
          EmptyState(Icon.warning, "Couldn't load the artifact", body = failure) {
            Btn("Try Again", tone = ButtonTone.Secondary, hugs = true) { page.reload() }
          }
        }
      }
    }
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun ArtifactWebView(page: ArtifactPage, openExternal: (String) -> Unit) {
  val context = LocalContext.current
  val view = remember(page) {
    WebView(context).apply {
      configure(this)
      setBackgroundColor(android.graphics.Color.TRANSPARENT)
      webViewClient = object : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
          page.isLoading = true
          page.failure = null
        }

        override fun onPageFinished(view: WebView, url: String?) {
          page.isLoading = false
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
          if (!request.isForMainFrame) return
          page.isLoading = false
          page.failure = error.description?.toString() ?: "The page didn't load."
        }
      }
      webChromeClient = object : WebChromeClient() {
        // A popup: sign-in stays here, anything else goes to the browser.
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message?): Boolean {
          val target = view.hitTestResult.extra
          if (target != null && !isSignInHost(android.net.Uri.parse(target).host)) {
            openExternal(target)
            return false
          }
          // Sign-in popups report back to the page that opened them, so they get a real window;
          // loading them in place loses the opener. One that turns out not to be sign-in goes out.
          val popup = WebView(view.context).apply { configure(this) }
          popup.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
              if (isSignInHost(request.url.host)) return false
              openExternal(request.url.toString())
              page.closePopup()
              return true
            }
          }
          popup.webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView) = page.closePopup()
          }
          val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
          transport.webView = popup
          resultMsg.sendToTarget()
          page.popup = popup
          return true
        }

        override fun onCloseWindow(window: WebView) {}
      }
      loadUrl(page.url)
    }
  }
  DisposableEffect(view) {
    page.webView = view
    onDispose {
      page.webView = null
      view.destroy()
    }
  }
  AndroidView({ view }, Modifier.fillMaxSize())
}

/** The artifact full screen over the transcript, as the phone's sheet. */
@Composable
internal actual fun ArtifactSheet(link: ArtifactLink, onDismiss: () -> Unit) {
  Dialog(onDismiss, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    ArtifactViewer(link, Modifier.fillMaxSize().background(ArgusTheme.colors.bg).statusBarsPadding().navigationBarsPadding(), onClose = onDismiss)
  }
}

@SuppressLint("SetJavaScriptEnabled")
private fun configure(view: WebView) {
  view.settings.javaScriptEnabled = true
  view.settings.domStorageEnabled = true
  view.settings.setSupportMultipleWindows(true)
  // Google refuses sign-in from a user agent marked as a web view.
  view.settings.userAgentString = view.settings.userAgentString.replace("; wv", "")
  CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
}

internal fun ArtifactPage.closePopup() {
  popup?.destroy()
  popup = null
}

/** A sign-in window over the artifact; it closes itself once signed in. */
@Composable
private fun SignInPopup(popup: WebView, close: () -> Unit) {
  val theme = ArgusTheme.colors
  Dialog(close, DialogProperties(usePlatformDefaultWidth = false)) {
    Column(Modifier.fillMaxSize().background(theme.bg).statusBarsPadding().navigationBarsPadding()) {
      Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Sign In", Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.SemiBold))
        IconBtn(Icon.close, "Cancel", size = 17.dp, onClick = close)
      }
      AndroidView({ popup }, Modifier.weight(1f).fillMaxWidth())
    }
  }
}
