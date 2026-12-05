package dev.houwert.argus.ui.icons

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * A file or folder's type icon, VS Code style. Decorative: the name beside it says what it is.
 * The colours are the icon set's own artwork, like an app icon, not theme tokens.
 */
@Composable
expect fun FileTypeIcon(
  path: String,
  modifier: Modifier = Modifier,
  isDirectory: Boolean = false,
  isExpanded: Boolean = false,
  size: Dp = 16.dp,
)

/** A named icon from the set, for the gallery's grid. */
@Composable
internal expect fun FileTypeIconNamed(name: String, size: Dp = 16.dp)
