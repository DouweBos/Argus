package dev.houwert.argus.ui.automations

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.FollowMenuItem
import dev.houwert.argus.core.automations.FollowRow
import dev.houwert.argus.core.automations.SignalFollows
import dev.houwert.argus.kit.protocol.generated.SignalFollow
import dev.houwert.argus.kit.protocol.generated.SignalFollowKind
import dev.houwert.argus.ui.components.ConfirmChoice
import dev.houwert.argus.ui.components.ConfirmChoicesDialog
import dev.houwert.argus.ui.components.MenuAction
import dev.houwert.argus.ui.components.OverflowMenu
import dev.houwert.argus.ui.components.SettingsEmptyItem
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsHeaderButton
import dev.houwert.argus.ui.components.SettingsRowIcon
import dev.houwert.argus.ui.components.TextPromptDialog
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** What the Following section can do; each call returns whether the computer took it. */
class FollowingActions(
  val add: suspend (url: String) -> Boolean,
  val extend: suspend (followId: String, endsAt: Double?) -> Boolean,
  val remove: suspend (followId: String) -> Boolean,
  val open: (SignalFollow) -> Unit,
  /** Starts one run looking back over the item and those derived from it. */
  val catchUp: suspend (followId: String) -> Boolean,
)

/**
 * The Following section of a saved signal automation. [teammateHandle] names who to send links
 * to when nothing is followed; null [actions] is a monitor-only device: the list, no Add or menu.
 */
data class FollowingContext(val teammateHandle: String? = null, val actions: FollowingActions? = null)

/** Its source, by kind. */
fun followIcon(kind: SignalFollowKind): ImageVector = when (kind) {
  SignalFollowKind.slackThread -> ArgusIcon.chat
  SignalFollowKind.slackChannel -> ArgusIcon.slack
  SignalFollowKind.pullRequest -> ArgusIcon.pullRequest
  SignalFollowKind.linearIssue -> ArgusIcon.issue
  else -> ArgusIcon.folder
}

/** Followed items with their reason and end, derived ones under their parent, then the Ended group dimmed. */
@Composable
fun FollowingSection(
  follows: List<SignalFollow>,
  context: FollowingContext,
  now: Double = System.currentTimeMillis().toDouble(),
) {
  val actions = context.actions
  val scope = rememberCoroutineScope()
  val sections = remember(follows, now) { SignalFollows.sections(follows, now) }
  var adding by remember { mutableStateOf(false) }
  var extending by remember { mutableStateOf<SignalFollow?>(null) }

  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ArgusTheme.metrics.space)) {
    SettingsGroup(
      title = "Following",
      accessory = actions?.let { { SettingsHeaderButton("Add", icon = ArgusIcon.plus) { adding = true } } },
    ) {
      if (sections.active.isEmpty()) {
        SettingsEmptyItem("Nothing followed", SignalFollows.emptyMessage(context.teammateHandle))
      }
      for (row in sections.active) FollowRowView(row, actions, onExtend = { extending = it })
    }
    if (sections.ended.isNotEmpty()) {
      SettingsGroup(title = "Ended", footer = "Kept for 30 days, then dropped.") {
        for (row in sections.ended) FollowRowView(row, actions, onExtend = { extending = it }, dimmed = true)
      }
    }
  }

  if (adding && actions != null) {
    TextPromptDialog(
      "Follow a Link", initial = "", confirmLabel = "Follow", placeholder = "Slack, GitHub or Linear link",
      onConfirm = { url -> scope.launch { actions.add(url) } },
      onDismiss = { adding = false },
    )
  }
  extending?.let { follow ->
    if (actions == null) return@let
    ConfirmChoicesDialog(
      "Extend ${follow.title}",
      SignalFollows.extensions(follow, now).map { option ->
        ConfirmChoice(option.label) { scope.launch { actions.extend(follow.id, option.endsAt) } }
      },
      onDismiss = { extending = null },
    )
  }
}

@Composable
private fun FollowRowView(row: FollowRow, actions: FollowingActions?, onExtend: (SignalFollow) -> Unit, dimmed: Boolean = false) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val follow = row.follow
  Row(
    Modifier
      .fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .alpha(if (dimmed) 0.55f else 1f)
      .padding(start = if (row.derived) 40.dp else 14.dp, end = if (actions != null) 2.dp else 14.dp, top = 6.dp, bottom = 6.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    SettingsRowIcon(followIcon(follow.kind))
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(follow.title, color = theme.text, style = argusFont(15), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(row.subtitle, color = theme.textMuted, style = argusFont(12), maxLines = 2, overflow = TextOverflow.Ellipsis)
      follow.unreachable?.let { why ->
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
          Icon(ArgusIcon.warning, null, Modifier.size(13.dp), tint = theme.warning)
          Text(why, color = theme.warning, style = argusFont(12), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
      }
    }
    if (actions != null) {
      val items = SignalFollows.menu(row).map { item ->
        when (item) {
          FollowMenuItem.Open -> MenuAction("Open", ArgusIcon.openExternal) { actions.open(follow) }
          FollowMenuItem.Extend -> MenuAction("Extend", ArgusIcon.clock) { onExtend(follow) }
          FollowMenuItem.CatchUp -> MenuAction("Catch up", ArgusIcon.history) { scope.launch { actions.catchUp(follow.id) } }
          FollowMenuItem.StopFollowing -> MenuAction("Stop following", ArgusIcon.close, destructive = true) { scope.launch { actions.remove(follow.id) } }
        }
      }
      OverflowMenu("More for ${follow.title}", items)
    }
  }
}
