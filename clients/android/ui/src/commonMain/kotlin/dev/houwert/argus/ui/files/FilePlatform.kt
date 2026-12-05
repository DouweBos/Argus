package dev.houwert.argus.ui.files

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.transcript.MarkdownDocument

/** A PDF's pages, top to bottom, with "3 of 12" over them; zoomable. */
@Composable
expect fun PdfDocumentView(bytes: ByteArray, modifier: Modifier = Modifier)

/**
 * An HTML page from a worktree in a web view that can't reach the network unless [allowNetwork].
 * The page loads from a placeholder origin answered only from the worktree, so relative scripts,
 * styles and images resolve; scripts run, but with no network and no storage have nowhere to send
 * anything. Links to other worktree files and the web go through [document]'s `open`.
 */
@Composable
expect fun SandboxedHtmlView(html: String, document: MarkdownDocument, allowNetwork: Boolean, modifier: Modifier = Modifier)

/** The page's origin: requests to it are answered from the worktree, never the network. */
internal const val PREVIEW_HOST = "argus-preview.invalid"
internal const val PREVIEW_ORIGIN = "https://$PREVIEW_HOST/"

internal fun previewMimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
  "html", "htm" -> "text/html"
  "css" -> "text/css"
  "js", "mjs" -> "text/javascript"
  "json" -> "application/json"
  "svg" -> "image/svg+xml"
  "png" -> "image/png"
  "jpg", "jpeg" -> "image/jpeg"
  "gif" -> "image/gif"
  "webp" -> "image/webp"
  "woff2" -> "font/woff2"
  else -> "application/octet-stream"
}

