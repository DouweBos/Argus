package dev.houwert.argus.ui.icons

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.RunnerIcon
import java.util.concurrent.ConcurrentHashMap

/** A runner's mark as a template that takes the surrounding tint, so it reads in both themes. */
object RunnerIcons {
  private val cache = ConcurrentHashMap<RunnerIcon, ImageVector>()

  /** Cached per mark so pickers can build their options outside composition. */
  fun of(icon: RunnerIcon?): ImageVector = icon?.let { cache.getOrPut(it) { vector(it) } } ?: Icon.terminal

  fun vector(icon: RunnerIcon): ImageVector {
    val width = icon.width.toFloat().coerceAtLeast(1f)
    val height = icon.height.toFloat().coerceAtLeast(1f)
    val scale = 24f / maxOf(width, height)
    val builder = ImageVector.Builder("Runner", (width * scale).dp, (height * scale).dp, width, height)
      .addGroup(translationX = -icon.minX.toFloat(), translationY = -icon.minY.toFloat())
    for (path in icon.paths) {
      builder.addPath(
        addPathNodes(path.d),
        pathFillType = if (path.evenOdd) PathFillType.EvenOdd else PathFillType.NonZero,
        fill = SolidColor(Color.Black),
      )
    }
    return builder.clearGroup().build()
  }
}

/** The runner's mark, or a generic glyph for a runner that sends none. */
@Composable
fun rememberRunnerIcon(icon: RunnerIcon?): ImageVector = remember(icon) { RunnerIcons.of(icon) }

@Composable
fun RunnerIcon(icon: RunnerIcon?, modifier: Modifier = Modifier, size: Dp = 16.dp, tint: Color = LocalContentColor.current) {
  Icon(rememberRunnerIcon(icon), null, modifier.size(size), tint = tint)
}
