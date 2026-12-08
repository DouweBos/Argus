package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.threadSurfaceIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Above a chat that started fresh: the earlier one is a tap away. */
@Composable
fun EarlierChatBar(onClick: () -> Unit) {
  val label = "Picked up from memory. Show the earlier chat"
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().argusClickable(rememberInteraction(), label = label, onClick = onClick).padding(vertical = 8.dp, horizontal = 12.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(Icon.history, null, Modifier.size(14.dp), tint = theme.textSecondary)
    Text(label, color = theme.textSecondary, style = argusFont(12))
  }
}

/** The thread pane beside the timeline, Slack style: a header naming the thread over its replies. */
@Composable
fun ThreadPane(
  thread: TeammateThread?,
  onClose: () -> Unit,
  onArchive: (() -> Unit)?,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val theme = ArgusTheme.colors
  Row(modifier.fillMaxHeight()) {
    Box(Modifier.width(1.dp).fillMaxHeight().background(theme.border))
    Column(Modifier.fillMaxHeight().background(theme.bg)) {
      Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        thread?.let { threadSurfaceIcon(it.surface) }?.let { Icon(it, null, Modifier.size(16.dp), tint = theme.textSecondary) }
        Column(Modifier.weight(1f)) {
          Text("Thread", color = theme.text, style = argusFont(15, FontWeight.SemiBold), maxLines = 1)
          thread?.let {
            Text(threadSubtitle(it), color = theme.textSecondary, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
          }
        }
        onArchive?.let { IconBtn(Icon.archive, "Archive thread", onClick = it) }
        IconBtn(Icon.close, "Close thread", onClick = onClose)
      }
      Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
      Box(Modifier.weight(1f).fillMaxWidth()) { content() }
    }
  }
}

/** Where a thread came from and what it is about, under its header. */
fun threadSubtitle(thread: TeammateThread): String =
  listOfNotNull(TeammateText.surfaceLabel(thread.surface), threadTitle(thread)).joinToString(" · ")

fun threadTitle(thread: TeammateThread): String = thread.title.trim().ifEmpty { "New conversation" }
