package dev.houwert.argus.ui.transcript

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.util.ArtifactLink

/** What a viewer action did, for telemetry. */
enum class ImageViewerAction { Save, Share, OpenFile }

/** The full-screen image pager over the transcript. */
@Composable
expect fun ImageViewerOverlay(viewer: ImageViewerState, host: HostStore, onAction: (ImageViewerAction) -> Unit = {})

/** An artifact over the transcript. */
@Composable
internal expect fun ArtifactSheet(link: ArtifactLink, onDismiss: () -> Unit)

/** Sign-in popups stay in the page; anything else opens in the browser. */
private val signInHosts = listOf("claude.ai", "anthropic.com", "accounts.google.com", "appleid.apple.com")

internal fun isSignInHost(host: String?): Boolean =
  host != null && signInHosts.any { host == it || host.endsWith(".$it") }
