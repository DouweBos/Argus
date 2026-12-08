package dev.houwert.argus.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.platform.decodeImage
import java.util.Base64

/** Projects' app icons by repo root; [ProjectBadge] draws one in place of the initials when its `key` has one. */
val LocalProjectIcons = compositionLocalOf<Map<String, ImageBitmap>> { emptyMap() }

/** Makes the host's detected project icons available to every [ProjectBadge] below. */
@Composable
fun ProvideProjectIcons(host: HostStore, content: @Composable () -> Unit) {
  val projects by host.projects.collectAsState()
  ProvideProjectIcons(projects, content)
}

/** Makes [projects]' icons available to every [ProjectBadge] below, decoding each one only when it changes. */
@Composable
fun ProvideProjectIcons(projects: List<RemoteProject>, content: @Composable () -> Unit) {
  val decoder = remember { ProjectIconDecoder(::decodeImage) }
  val icons = remember(projects) { decoder.icons(ProjectIconDecoder.pngs(projects)) }
  CompositionLocalProvider(LocalProjectIcons provides icons, content = content)
}

/**
 * Turns `projects.list`'s base64 PNGs into images, keyed by repo root. Remembers the last
 * decode per project, so a re-list only decodes the icons that changed; a project whose PNG
 * doesn't decode is left out and keeps its initials.
 */
class ProjectIconDecoder<T : Any>(private val decode: (ByteArray) -> T?) {
  private var cache = emptyMap<String, Pair<String, T?>>()

  fun icons(pngs: Map<String, String>): Map<String, T> {
    val next = pngs.mapValues { (root, png) -> cache[root]?.takeIf { it.first == png } ?: (png to bytes(png)?.let(decode)) }
    cache = next
    return buildMap { next.forEach { (root, entry) -> entry.second?.let { put(root, it) } } }
  }

  companion object {
    /** The projects that carry an icon, by repo root; older hosts send none. */
    fun pngs(projects: List<RemoteProject>): Map<String, String> =
      buildMap { projects.forEach { p -> p.iconPng?.takeIf { it.isNotBlank() }?.let { put(p.repoRoot, it) } } }

    internal fun bytes(base64: String): ByteArray? = runCatching { Base64.getMimeDecoder().decode(base64) }.getOrNull()?.takeIf { it.isNotEmpty() }
  }
}
