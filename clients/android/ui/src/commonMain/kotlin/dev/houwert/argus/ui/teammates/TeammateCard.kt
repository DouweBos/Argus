package dev.houwert.argus.ui.teammates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.TeammateLastLine
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.TeammatesOverview
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * One teammate on the teammates list: who it is and whether it's working, its tagline, what it
 * last said, and its duties with the unread report dot. Taps and menus belong to the caller.
 */
@Composable
fun TeammateCard(
  summary: TeammateSummary,
  footer: String,
  modifier: Modifier = Modifier,
  hovered: Boolean = false,
) {
  val theme = ArgusTheme.colors
  val teammate = summary.teammate
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  Column(
    modifier
      .fillMaxWidth()
      .clip(shape)
      .background(theme.surface)
      .then(if (hovered) Modifier.background(theme.bgHover) else Modifier)
      .border(0.5.dp, if (hovered) theme.borderStrong else theme.border, shape)
      .padding(14.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    IdentityRow(summary)
    if (teammate.tagline.isNotBlank()) {
      Text(teammate.tagline, color = theme.textMuted, style = ArgusTheme.typography.footnote, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    LastLine(summary)
    Box(Modifier.fillMaxWidth().height(0.5.dp).background(theme.border))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      Text(footer, Modifier.weight(1f), color = theme.textSecondary, style = ArgusTheme.typography.caption, maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (summary.hasUnreadReport) {
        Box(Modifier.size(8.dp).background(theme.accent, CircleShape).semantics { contentDescription = "Unread report" })
      }
    }
  }
}

@Composable
private fun IdentityRow(summary: TeammateSummary) {
  val theme = ArgusTheme.colors
  val teammate = summary.teammate
  val working = summary.working == true
  Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
    Box {
      TeammateAvatar(teammate.name, teammate.color, teammate.avatar, Modifier.alpha(if (teammate.enabled) 1f else 0.5f), size = 48.dp)
      if (working) {
        Box(
          Modifier.align(Alignment.BottomEnd).size(14.dp)
            .background(theme.surface, CircleShape).padding(2.dp)
            .background(theme.accent, CircleShape),
        )
      }
    }
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(teammate.name, color = theme.text, style = ArgusTheme.typography.headline, maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(TeammateText.handle(teammate.handle), color = theme.textMuted, style = ArgusTheme.typography.footnote, maxLines = 1)
    }
    when {
      working -> TeammateStatusChip("Working", Tone.Accent, pulse = true)
      !teammate.enabled -> TeammateStatusChip("Paused", Tone.Muted)
    }
  }
}

/** Working (accent, pulsing dot) or Paused (muted) on a card's trailing edge. */
@Composable
fun TeammateStatusChip(label: String, tone: Tone, modifier: Modifier = Modifier, pulse: Boolean = false) {
  val theme = ArgusTheme.colors
  Row(
    modifier.clip(CircleShape).background(tone.soft(theme)).padding(horizontal = 8.dp, vertical = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(5.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (pulse) StatusDot(tone, pulse = true)
    Text(label, color = tone.color(theme), style = argusFont(11, FontWeight.SemiBold), maxLines = 1)
  }
}

@Composable
private fun LastLine(summary: TeammateSummary) {
  val theme = ArgusTheme.colors
  val line = TeammatesOverview.lastLine(summary)
  val text = TeammatesOverview.lastLineText(line) ?: return
  val color = when (line) {
    is TeammateLastLine.Working -> theme.accent
    is TeammateLastLine.Failed -> theme.warning
    TeammateLastLine.Empty -> theme.textMuted
    else -> theme.text
  }
  Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Top) {
    val surface = (line as? TeammateLastLine.Message)?.surface
    surface?.let(::threadSurfaceIcon)?.let {
      Icon(it, TeammateText.surfaceLabel(surface), Modifier.padding(top = 2.dp).size(13.dp), tint = theme.textSecondary)
    }
    Text(text, Modifier.weight(1f), color = color, style = ArgusTheme.typography.subheadline, maxLines = 2, overflow = TextOverflow.Ellipsis)
    if (line !is TeammateLastLine.Empty) {
      TeammateText.lastActivityAt(summary)?.let {
        Text(Labels.timeAgo(it), color = theme.textMuted, style = ArgusTheme.typography.caption, maxLines = 1)
      }
    }
  }
}
