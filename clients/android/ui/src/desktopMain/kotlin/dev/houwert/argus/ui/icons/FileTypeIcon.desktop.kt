package dev.houwert.argus.ui.icons

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.loadXmlImageVector
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import java.util.concurrent.ConcurrentHashMap
import org.xml.sax.InputSource

/** The Android vector drawables, bundled on the classpath under `fileicons/`. */
private object DesktopFileIcons {
  private val vectors = ConcurrentHashMap<String, ImageVector>()

  val lookup: FileIcon.Lookup get() = FileIcon.lookup { resource("FileIcons.json")?.decodeToString() }

  private fun resource(path: String): ByteArray? =
    DesktopFileIcons::class.java.classLoader.getResourceAsStream(path)?.use { it.readBytes() }

  private fun load(name: String, density: Density): ImageVector? {
    vectors[name]?.let { return it }
    val bytes = resource("fileicons/fileicon_${name.replace('-', '_')}.xml") ?: return null
    return runCatching { loadXmlImageVector(InputSource(bytes.inputStream()), density) }.getOrNull()?.also { vectors[name] = it }
  }

  fun vector(name: String, dark: Boolean, density: Density): ImageVector? =
    (if (dark) load("$name-dark", density) else null) ?: load(name, density) ?: load(FileIcon.FILE, density)
}

@Composable
actual fun FileTypeIcon(path: String, modifier: Modifier, isDirectory: Boolean, isExpanded: Boolean, size: Dp) {
  FileTypeIconNamed(remember(path, isDirectory, isExpanded) { FileIcon.name(path, isDirectory, isExpanded, DesktopFileIcons.lookup) }, size, modifier)
}

@Composable
internal actual fun FileTypeIconNamed(name: String, size: Dp) = FileTypeIconNamed(name, size, Modifier)

@Composable
private fun FileTypeIconNamed(name: String, size: Dp, modifier: Modifier) {
  val density = LocalDensity.current
  val dark = dev.houwert.argus.ui.theme.ArgusTheme.colors.isDark
  val vector = remember(name, dark) { DesktopFileIcons.vector(name, dark, density) } ?: return
  Image(rememberVectorPainter(vector), contentDescription = null, modifier = modifier.size(size))
}
