package dev.houwert.argus.ui.teammates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.NowPart
import dev.houwert.argus.core.teammates.TeammatesOverview
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.automations.AutomationRowLogic
import dev.houwert.argus.ui.components.AccentLink
import dev.houwert.argus.ui.components.Chip
import dev.houwert.argus.ui.components.DividedColumn
import dev.houwert.argus.ui.components.SectionHeader
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.label
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone

/**
 * "2 working now · 3 new reports · next duty at 9:00": one line of links on a wide window, a
 * horizontally scrolling row of chips on a phone. Each part opens what it counts.
 */
@Composable
fun TeammatesNowStrip(parts: List<NowPart>, wide: Boolean, modifier: Modifier = Modifier, onOpen: (NowPart) -> Unit) {
  if (parts.isEmpty()) return
  val theme = ArgusTheme.colors
  if (wide) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      parts.forEachIndexed { index, part ->
        if (index > 0) Text("·", color = theme.textMuted, style = ArgusTheme.typography.footnote)
        AccentLink(part.label, size = 13) { onOpen(part) }
      }
    }
  } else {
    Row(
      modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      for (part in parts) {
        Chip(
          part.label,
          icon = when (part.kind) {
            NowPart.Kind.Working -> Icon.agent
            NowPart.Kind.Reports -> Icon.inbox
            NowPart.Kind.Upcoming -> Icon.clock
          },
          tone = if (part.kind == NowPart.Kind.Working) Tone.Accent else null,
        ) { onOpen(part) }
      }
    }
  }
}

/** The automations no teammate runs: a header with Show All, then up to five compact rows on a surface. */
@Composable
fun BackgroundAutomationsSection(
  automations: List<RemoteAutomation>,
  lastRun: (RemoteAutomation) -> RemoteAutomationRunStatus?,
  modifier: Modifier = Modifier,
  onShowAll: () -> Unit,
  onOpen: (RemoteAutomation) -> Unit,
) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      SectionHeader("Background automations", Modifier.weight(1f), count = automations.size)
      AccentLink("Show All", size = 13, onClick = onShowAll)
    }
    DividedColumn(
      Modifier.fillMaxWidth().clip(shape).background(theme.surface).border(0.5.dp, theme.border, shape),
    ) {
      for (automation in automations.take(TeammatesOverview.BACKGROUND_LIMIT)) {
        BackgroundAutomationRow(automation, lastRun(automation)) { onOpen(automation) }
      }
    }
  }
}

/** A compact automation row: the last run's dot, its name, its trigger, and when it runs next or last ran. */
@Composable
fun BackgroundAutomationRow(automation: RemoteAutomation, lastRun: RemoteAutomationRunStatus?, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier
      .fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .argusClickable(interaction, label = "Open ${automation.name}", onClick = onClick)
      .background(if (interaction.hovered) theme.bgHover else theme.surface)
      .padding(horizontal = 14.dp, vertical = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    StatusDot(
      AutomationRowLogic.dotTone(automation, lastRun), pulse = automation.running,
      contentDescription = lastRun?.let { "Last run ${it.label}" },
    )
    // Name and trigger share what's left; the time keeps the trailing edge.
    Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(
        automation.name, Modifier.weight(1f, fill = false), color = theme.text, style = ArgusTheme.typography.subheadline,
        maxLines = 1, overflow = TextOverflow.Ellipsis,
      )
      Text(
        Labels.triggerLabel(automation), Modifier.weight(1f, fill = false), color = theme.textSecondary,
        style = ArgusTheme.typography.footnote, maxLines = 1, overflow = TextOverflow.Ellipsis,
      )
    }
    TeammatesOverview.backgroundTime(automation)?.let {
      Text(it, color = theme.textMuted, style = ArgusTheme.typography.footnote, maxLines = 1)
    }
  }
}
