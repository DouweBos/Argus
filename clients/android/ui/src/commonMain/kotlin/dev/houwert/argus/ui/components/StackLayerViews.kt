package dev.houwert.argus.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.StackLayer
import dev.houwert.argus.kit.protocol.generated.StackLayerHealth
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

private const val DEPTH_STEP = 12

/** What a layer's health says, for its icon's description. */
val StackLayerHealth.label: String
  get() = when (this) {
    StackLayerHealth.needsRestack -> "Needs restack"
    StackLayerHealth.parentMerged -> "Parent merged"
    else -> rawValue
  }

/**
 * One layer of a branch stack in a scope menu: its branch, indented by depth, then commits, its pull
 * request and anything wrong with it. The session's own layer is in bold.
 */
@Composable
fun StackLayerLabel(layer: StackLayer, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Row(
    modifier.padding(start = (layer.depth.toInt() * DEPTH_STEP).dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (layer.depth > 0) Icon(Icons.stacked, null, Modifier.size(12.dp), tint = theme.textMuted)
    Text(
      layer.branch, Modifier.weight(1f, fill = false), color = theme.text,
      style = argusFont(14, if (layer.isCurrent) FontWeight.SemiBold else FontWeight.Normal, mono = true),
      maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
    )
    val commits = layer.commitCount.toInt()
    Text("$commits commit${if (commits == 1) "" else "s"}", color = theme.textMuted, style = argusFont(12), maxLines = 1, softWrap = false)
    layer.pullRequest?.let { Text("#${it.number.toInt()}", color = theme.textMuted, style = argusFont(12), maxLines = 1, softWrap = false) }
    for (health in layer.health) {
      Icon(
        if (health == StackLayerHealth.parentMerged) Icons.merge else Icons.restack, health.label,
        Modifier.size(13.dp), tint = theme.warning,
      )
    }
  }
}
