package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.ThreadAnchor
import dev.houwert.argus.core.teammates.ThreadAnchors
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.teammates.threadSurfaceIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Told when a thread opens from its anchor; the app records it its own way. */
val LocalTeammateThreadOpened = staticCompositionLocalOf<((TeammateThreadSurface) -> Unit)?> { null }

/** Where the anchor came from, beside its author. */
@Composable
internal fun ThreadSurfaceMark(anchor: ThreadAnchor) {
  val icon = threadSurfaceIcon(anchor.surface) ?: return
  Icon(icon, TeammateText.surfaceLabel(anchor.surface), Modifier.size(13.dp), tint = ArgusTheme.colors.textMuted)
}

/** Under an anchor, Slack style: "3 replies · last reply 2m ago", accented with a dot while unread. */
@Composable
internal fun ThreadAnchorReplies(anchor: ThreadAnchor, onOpen: ((ThreadAnchor) -> Unit)?) {
  val theme = ArgusTheme.colors
  val opened = LocalTeammateThreadOpened.current
  val replies = ThreadAnchors.repliesLabel(anchor)
  val clickable = onOpen?.let { open ->
    Modifier.argusClickable(rememberInteraction(), shape = RoundedCornerShape(4.dp), label = "Open thread") {
      opened?.invoke(anchor.surface)
      open(anchor)
    }
  } ?: Modifier
  Row(
    clickable.padding(horizontal = 4.dp, vertical = 2.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (anchor.unread) {
      Box(Modifier.size(7.dp).background(theme.accent, CircleShape).semantics { contentDescription = "Unread" })
    }
    Text(replies, color = theme.accent, style = argusFont(12, if (anchor.unread) FontWeight.Bold else FontWeight.Medium), maxLines = 1)
    ThreadAnchors.lastReplyLabel(anchor)?.let { Text("· $it", color = theme.textMuted, style = argusFont(12), maxLines = 1) }
  }
}
