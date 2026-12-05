package dev.houwert.argus.ui.files

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import dev.houwert.argus.core.files.MarkdownTarget
import dev.houwert.argus.core.files.SessionFilePaths
import dev.houwert.argus.ui.transcript.MarkdownDocument
import dev.houwert.argus.ui.web.BytesResource
import dev.houwert.argus.ui.web.CefBrowserView
import dev.houwert.argus.ui.web.PageRequests
import dev.houwert.argus.ui.web.WebEngineGate
import dev.houwert.argus.ui.web.rememberCefBrowser
import java.net.URI
import java.net.URLEncoder
import javax.swing.SwingUtilities
import kotlinx.coroutines.runBlocking
import org.cef.browser.CefRendering

/** Worktree-relative path of a URL on [PREVIEW_ORIGIN]; null for anything else or anything climbing out. */
internal fun previewPath(url: String): String? {
  val uri = runCatching { URI(url) }.getOrNull() ?: return null
  if (uri.scheme != "https" || uri.host != PREVIEW_HOST) return null
  return SessionFilePaths.normalized(uri.path.orEmpty().trimStart('/'))
}

internal fun previewUrl(path: String): String =
  PREVIEW_ORIGIN + path.split('/').joinToString("/") { URLEncoder.encode(it, Charsets.UTF_8).replace("+", "%20") }

/** Chromium with every request answered by [PageRequests]: the worktree, or nothing unless [allowNetwork]. */
@Composable
actual fun SandboxedHtmlView(html: String, document: MarkdownDocument, allowNetwork: Boolean, modifier: Modifier) {
  // Read on Chromium's IO thread, so it sees the latest text without a new browser.
  val current = remember { Current(html, allowNetwork) }
  current.html = html
  current.allowNetwork = allowNetwork
  WebEngineGate(modifier) {
    val browser = rememberCefBrowser(document.path) { client ->
      client.addRequestHandler(
        PageRequests(
          answer = { url -> answer(url, document, current) },
          navigate = { url, _ -> navigate(url, document) },
        ),
      )
      client.createBrowser(previewUrl(document.path), CefRendering.DEFAULT, false)
    }
    val shown = remember(browser) { arrayOf<Any?>(html, allowNetwork) }
    LaunchedEffect(browser, html, allowNetwork) {
      if (browser == null || (shown[0] == html && shown[1] == allowNetwork)) return@LaunchedEffect
      shown[0] = html
      shown[1] = allowNetwork
      browser.reloadIgnoreCache()
    }
    CefBrowserView(browser, modifier)
  }
}

private fun answer(url: String, document: MarkdownDocument, current: Current): BytesResource? {
  val path = previewPath(url)
  if (path == null) {
    val inline = url.startsWith("data:") || url.startsWith("blob:")
    return if (inline || current.allowNetwork) null else BytesResource.blocked()
  }
  val bytes = if (path == document.path) current.html.toByteArray() else runBlocking { document.loadFile(path) }
  return bytes?.let { BytesResource(200, previewMimeType(path), it) } ?: BytesResource.notFound()
}

/** True cancels: other worktree files and the web open through the document, never in place. */
private fun navigate(url: String, document: MarkdownDocument): Boolean {
  val path = previewPath(url)
  val target = when {
    path == document.path -> return false
    path != null -> MarkdownTarget.File(path)
    url.startsWith("http:") || url.startsWith("https:") || url.startsWith("mailto:") -> MarkdownTarget.External(url)
    else -> null
  }
  if (target != null) SwingUtilities.invokeLater { document.open(target) }
  return true
}

private class Current(@Volatile var html: String, @Volatile var allowNetwork: Boolean)
