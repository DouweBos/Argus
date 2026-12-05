package dev.houwert.argus.ui.icons

import android.annotation.SuppressLint
import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.theme.ArgusTheme

/** The bundled drawables, resolved by name. */
internal object FileIconDrawables {
  fun lookup(context: Context): FileIcon.Lookup =
    FileIcon.lookup { context.assets.open("FileIcons.json").bufferedReader().use { it.readText() } }

  /**
   * The bundled drawable for an icon name (`folder-src-open` → `R.drawable.fileicon_folder_src_open`).
   * A few have a `_dark` twin, picked by the Argus scheme rather than the system's night mode.
   */
  @SuppressLint("DiscouragedApi")
  fun drawable(context: Context, name: String, dark: Boolean): Int {
    val res = context.resources
    fun id(n: String) = res.getIdentifier("fileicon_" + n.replace('-', '_'), "drawable", context.packageName)
    return (if (dark) id("$name-dark") else 0).takeIf { it != 0 } ?: id(name).takeIf { it != 0 } ?: id(FileIcon.FILE)
  }
}

/**
 * A file or folder's type icon, VS Code style. Decorative: the name beside it says what it is.
 * The colours are the icon set's own artwork, like an app icon, not theme tokens.
 */
@Composable
actual fun FileTypeIcon(
  path: String,
  modifier: Modifier,
  isDirectory: Boolean,
  isExpanded: Boolean,
  size: Dp,
) {
  val context = LocalContext.current
  val dark = ArgusTheme.colors.isDark
  val id =
    remember(path, isDirectory, isExpanded, dark) {
      FileIconDrawables.drawable(context, FileIcon.name(path, isDirectory, isExpanded, FileIconDrawables.lookup(context)), dark)
    }
  Image(painterResource(id), contentDescription = null, modifier = modifier.size(size))
}

/** A named icon from the set, for the gallery's grid. */
@Composable
internal actual fun FileTypeIconNamed(name: String, size: Dp) {
  val context = LocalContext.current
  val dark = ArgusTheme.colors.isDark
  Image(painterResource(remember(name, dark) { FileIconDrawables.drawable(context, name, dark) }), name, Modifier.size(size))
}
