package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.lastActiveAt
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.FormSheet
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** The top bar's way into the side threads, badged with how many there are. */
@Composable
internal fun ThreadsButton(count: Int, onClick: () -> Unit) {
  val label = if (count > 0) "Threads ($count)" else "Threads"
  IconButton(onClick) {
    if (count <= 0) return@IconButton Icon(Icon.sideQuestion, label)
    val theme = ArgusTheme.colors
    BadgedBox(badge = { Badge(containerColor = theme.accent, contentColor = theme.onAccent) { Text("$count") } }) {
      Icon(Icon.sideQuestion, label)
    }
  }
}

/** Slack, Linear and handoff conversations and earlier chats, beside the one chat. */
@Composable
internal fun ThreadsSheet(
  threads: List<TeammateThread>,
  currentId: String?,
  canArchive: Boolean,
  onDismiss: () -> Unit,
  pick: (TeammateThread) -> Unit,
  archive: (TeammateThread) -> Unit,
) {
  FormSheet("Threads", onDismiss, cancelLabel = "Done") {
    if (threads.isEmpty()) {
      MutedText("Conversations from Slack, Linear and other teammates show up here.", Modifier.padding(horizontal = 4.dp))
      return@FormSheet
    }
    ListSection {
      for (thread in threads) {
        val meta = "${TeammateText.surfaceLabel(thread.surface) ?: "Earlier chat"} · ${Labels.timeAgo(thread.lastActiveAt)}"
        ListRow(
          threadTitle(thread),
          subtitle = meta,
          icon = if (thread.failure != null) Icon.warning else surfaceIcon(thread.surface) ?: Icon.chat,
          iconTint = if (thread.failure != null) ArgusTheme.colors.error else null,
          chevron = false,
          trailing = when {
            thread.id == currentId -> ({ Icon(Icon.check, "Showing", tint = ArgusTheme.colors.accent) })
            canArchive -> ({
              IconButton({ archive(thread) }) { Icon(Icon.archive, "Archive", tint = ArgusTheme.colors.textSecondary) }
            })
            else -> null
          },
          onClick = { pick(thread) },
        )
      }
    }
  }
}

/** Above a chat that started fresh: the earlier one is a tap away. */
@Composable
internal fun EarlierChatBar(onClick: () -> Unit) {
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

/** Where an outside conversation came from; none for one started in Argus. */
internal fun surfaceIcon(surface: TeammateThreadSurface): ImageVector? = when (surface) {
  TeammateThreadSurface.slack -> Icon.chat
  TeammateThreadSurface.linear -> Icon.issue
  TeammateThreadSurface.handoff -> Icon.person
  else -> null
}

internal fun threadTitle(thread: TeammateThread): String = thread.title.trim().ifEmpty { "New conversation" }
