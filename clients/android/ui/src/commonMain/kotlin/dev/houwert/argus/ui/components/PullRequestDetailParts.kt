package dev.houwert.argus.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.PullRequestReactions
import dev.houwert.argus.core.pullrequests.pullRequestSizeSegments
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestReaction
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestTextBlock
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestTextBlockKind
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.MarkdownView

/** A GitHub person: their avatar, or their initials until it loads. */
@Composable
fun PersonAvatar(login: String?, avatarUrl: String?, size: Dp = 20.dp, modifier: Modifier = Modifier) {
  AccountAvatar(login?.take(1)?.uppercase(), modifier, imageUrl = avatarUrl, size = size)
}

/** GitHub's diffstat: five segments split between additions and deletions, all neutral when nothing changed. */
@Composable
fun PullRequestSizeBar(additions: Int, deletions: Int, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val green = pullRequestSizeSegments(additions, deletions)
  val changed = additions + deletions > 0
  Row(modifier.clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
    repeat(5) { i ->
      val color = when {
        !changed -> theme.bgTertiary
        i < green -> theme.success
        else -> theme.error
      }
      Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
    }
  }
}

/** A thin track filled to [fraction]. */
@Composable
fun ProgressLine(fraction: Float, modifier: Modifier = Modifier, tone: Tone = Tone.Success) {
  val theme = ArgusTheme.colors
  Box(modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(theme.bgTertiary)) {
    Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).fillMaxHeight().clip(CircleShape).background(tone.color(theme)))
  }
}

/**
 * A pull request body or comment as the host cleaned it: markdown, and `<details>` as collapsed
 * disclosures. [fallback] is the raw body, for a host that predates blocks.
 */
@Composable
fun PullRequestBody(blocks: List<RemotePullRequestTextBlock>?, fallback: String, modifier: Modifier = Modifier, baseSize: Int = 14) {
  Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (blocks.isNullOrEmpty()) {
      if (fallback.isNotBlank()) MarkdownView(fallback, baseSize = baseSize)
      return@Column
    }
    for (block in blocks) {
      if (block.kind == RemotePullRequestTextBlockKind.details) DetailsDisclosure(block.summary ?: "Details", block.markdown, baseSize)
      else MarkdownView(block.markdown, baseSize = baseSize)
    }
  }
}

@Composable
private fun DetailsDisclosure(summary: String, markdown: String, baseSize: Int) {
  val theme = ArgusTheme.colors
  var open by rememberSaveable(summary, markdown) { mutableStateOf(false) }
  val interaction = rememberInteraction()
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(
      Modifier.fillMaxWidth().argusClickable(interaction, label = summary) { open = !open }
        .semantics { stateDescription = if (open) "Expanded" else "Collapsed" },
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(if (open) Icons.chevronDown else Icons.chevronRight, null, Modifier.size(12.dp), tint = theme.textMuted)
      MarkdownView(summary, Modifier.weight(1f), baseSize = baseSize)
    }
    if (open) MarkdownView(markdown, Modifier.padding(start = 18.dp), baseSize = baseSize)
  }
}

/**
 * Reactions under a description or comment: the smiley that opens the picker, then each with its count,
 * highlighted when it includes yours. [onToggle] is null without control. The smiley is chip-sized; Compose
 * widens a small clickable's hit area to the minimum touch target, so the row stays as low as the Mac's.
 */
@Composable
fun ReactionsRow(reactions: List<RemotePullRequestReaction>, onToggle: ((content: String, reacted: Boolean) -> Unit)?, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val shown = reactions.filter { it.count > 0 }
  if (shown.isEmpty() && onToggle == null) return
  FlowRow(modifier, spacing = 6.dp, rowSpacing = 6.dp, packed = true) {
    if (onToggle != null) ReactionPicker(shown) { content, reacted -> onToggle(content, reacted) }
    for (reaction in shown) {
      val emoji = PullRequestReactions.emoji(reaction.content) ?: continue
      val interaction = rememberInteraction()
      val shape = CircleShape
      Row(
        Modifier.clip(shape)
          .then(
            if (onToggle != null) Modifier.argusClickable(interaction, shape = shape, label = "${reaction.content.lowercase()} reaction") {
              onToggle(reaction.content, reaction.viewerHasReacted)
            } else Modifier,
          )
          .background(if (reaction.viewerHasReacted) theme.accentSoft else Color.Transparent)
          .border(1.dp, if (reaction.viewerHasReacted) theme.accentBorder else theme.border, shape)
          .height(ReactionChipHeight)
          .padding(horizontal = 8.dp)
          .semantics(mergeDescendants = true) { contentDescription = "${reaction.content.lowercase()}, ${reaction.count.toInt()}" },
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(emoji, style = argusFont(12))
        Text(
          "${reaction.count.toInt()}", color = if (reaction.viewerHasReacted) theme.accent else theme.textSecondary,
          style = argusFont(11, FontWeight.Medium),
        )
      }
    }
  }
}

private val ReactionChipHeight = 22.dp

@Composable
private fun ReactionPicker(current: List<RemotePullRequestReaction>, onPick: (String, Boolean) -> Unit) {
  val theme = ArgusTheme.colors
  var open by rememberSaveable { mutableStateOf(false) }
  Box {
    val interaction = rememberInteraction()
    Box(
      Modifier.size(26.dp, ReactionChipHeight)
        .argusClickable(interaction, shape = CircleShape, label = "Add reaction") { open = true }
        .border(1.dp, theme.border, CircleShape),
      contentAlignment = Alignment.Center,
    ) { Icon(Icons.addReaction, null, Modifier.size(13.dp), tint = theme.textSecondary) }
    DropdownMenu(open, { open = false }, containerColor = theme.surface) {
      Row(Modifier.padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for ((content, emoji) in PullRequestReactions.all) {
          val mine = current.any { it.content == content && it.viewerHasReacted }
          val interaction = rememberInteraction()
          Box(
            Modifier.size(32.dp).clip(RoundedCornerShape(6.dp))
              .background(if (mine) theme.accentSoft else theme.surface)
              .argusClickable(interaction, shape = RoundedCornerShape(6.dp), label = content.lowercase()) {
                open = false
                onPick(content, mine)
              },
            contentAlignment = Alignment.Center,
          ) { Text(emoji, style = argusFont(16)) }
        }
      }
    }
  }
}

/** One titled sidebar section; "None" muted when it has nothing, so layouts don't shift between PRs. */
@Composable
fun SidebarSection(title: String, empty: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  Column(modifier.fillMaxWidth().padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Text(title, color = theme.textSecondary, style = argusFont(12, FontWeight.SemiBold))
    if (empty) MutedText("None") else content()
  }
}

/** A hairline between sidebar sections. */
@Composable
fun Hairline(modifier: Modifier = Modifier) {
  Box(modifier.fillMaxWidth().height(0.5.dp).background(ArgusTheme.colors.border))
}

/** The rail's knot: a small glyph on a filled circle, centered on the timeline's line. */
@Composable
fun RailKnot(icon: ImageVector, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Box(modifier.size(22.dp).clip(CircleShape).background(theme.bgSecondary).border(1.dp, theme.border, CircleShape), contentAlignment = Alignment.Center) {
    Icon(icon, null, Modifier.size(12.dp), tint = theme.textSecondary)
  }
}

/** Width of the rail's gutter; the line runs down its middle. */
val RailGutter: Dp = 22.dp

/** A thin vertical line [RailGutter]/2 in from [inset], under whatever the column draws. */
fun Modifier.timelineRail(color: Color, inset: Dp = 0.dp): Modifier = drawBehind {
  val x = (inset + RailGutter / 2).toPx()
  drawLine(color, Offset(x, 0f), Offset(x, size.height), strokeWidth = 1.dp.toPx())
}

/** A card whose top is a tinted header strip (who, when, a menu), the body under it. */
@Composable
fun StripCard(
  header: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit,
  modifier: Modifier = Modifier,
  content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
  val theme = ArgusTheme.colors
  Column(modifier.fillMaxWidth().cardSurface()) {
    Row(
      Modifier.fillMaxWidth().background(theme.bgTertiary.copy(alpha = theme.bgTertiary.alpha * 0.5f)).padding(horizontal = 12.dp, vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
      content = header,
    )
    Hairline()
    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
  }
}
