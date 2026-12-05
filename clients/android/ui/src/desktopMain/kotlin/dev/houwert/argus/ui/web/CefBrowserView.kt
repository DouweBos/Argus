package dev.houwert.argus.ui.web

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.awt.SwingPanel
import androidx.compose.ui.unit.dp
import dev.datlag.kcef.KCEFBrowser
import dev.datlag.kcef.KCEFClient
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import java.awt.Color as AwtColor
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** [content] once the web engine is up; its download progress, or why it failed, until then. */
@Composable
fun WebEngineGate(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val state by WebEngine.state.collectAsState()
  DisposableEffect(Unit) {
    WebEngine.start()
    onDispose {}
  }
  when (val current = state) {
    WebEngine.State.Ready -> content()
    is WebEngine.State.Failed -> EmptyState(Icon.warning, "The web view couldn't start", modifier, body = current.message) {
      Btn("Try Again", tone = ButtonTone.Secondary, hugs = true) { WebEngine.start() }
    }
    is WebEngine.State.Installing -> Loading(
      current.progress?.let { "Downloading the web view, ${(it * 100).toInt()}%" } ?: "Setting up the web view",
      modifier,
    )
    WebEngine.State.Idle -> Loading("Setting up the web view", modifier)
  }
}

/**
 * A browser for as long as [keys] stay the same, made by [create] on a client of its own; both are
 * disposed when it leaves. Null while it's being made, or when it couldn't be.
 */
@Composable
fun rememberCefBrowser(vararg keys: Any?, create: (KCEFClient) -> KCEFBrowser): KCEFBrowser? {
  val scope = rememberCoroutineScope()
  var browser by remember(*keys) { mutableStateOf<KCEFBrowser?>(null) }
  DisposableEffect(*keys) {
    var disposed = false
    var made: KCEFBrowser? = null
    val job = scope.launch {
      try {
        val client = WebEngine.newClient()
        val next = withContext(Dispatchers.Main) { create(client) }
        if (disposed) release(next) else {
          made = next
          browser = next
        }
      } catch (error: Exception) {
        if (error is CancellationException) throw error
      }
    }
    onDispose {
      disposed = true
      job.cancel()
      made?.let(::release)
    }
  }
  return browser
}

private fun release(browser: KCEFBrowser) {
  runCatching { browser.dispose() }
  runCatching { browser.client.dispose() }
}

/** A Chromium browser in the layout: a heavyweight AWT component, so it always draws on top. */
@Composable
fun CefBrowserView(browser: KCEFBrowser?, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  if (browser == null) {
    Box(modifier.fillMaxSize().background(theme.bg), contentAlignment = Alignment.Center) { Loading("Loading") }
    return
  }
  SwingPanel(
    background = theme.bg,
    modifier = modifier.fillMaxSize(),
    factory = { browser.uiComponent.apply { background = AwtColor(0, 0, 0, 0) } },
  )
}
