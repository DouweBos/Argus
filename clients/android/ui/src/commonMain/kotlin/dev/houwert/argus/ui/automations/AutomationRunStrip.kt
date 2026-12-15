package dev.houwert.argus.ui.automations

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.RunStrip
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.label
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.theme.ArgusColors
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The last thirty runs as bars, oldest left, coloured by outcome and as tall as they took, with
 * the counts and cost under them. Hovering (long-pressing on a phone) a bar names that run; a tap opens it.
 */
@Composable
fun AutomationRunStrip(strip: RunStrip, runs: List<RemoteAutomationRun>, onOpen: (String) -> Unit) {
  val byId = runs.associateBy { it.id }
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.fillMaxWidth().height(40.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.Bottom) {
      for (bar in strip.bars) StripBar(bar, byId[bar.id], onOpen)
    }
    if (strip.summary.isNotEmpty()) Text(strip.summary, color = ArgusTheme.colors.textSecondary, style = argusFont(13))
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StripBar(bar: RunStrip.Bar, run: RemoteAutomationRun?, onOpen: (String) -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(2.dp)
  TooltipBox(
    TooltipDefaults.rememberPlainTooltipPositionProvider(),
    { PlainTooltip { Text(run?.let(::barTooltip) ?: bar.status.label) } },
    rememberTooltipState(),
  ) {
    Box(Modifier.width(10.dp).fillMaxHeight(), contentAlignment = Alignment.BottomCenter) {
      Box(
        Modifier.fillMaxWidth().fillMaxHeight(bar.height.toFloat())
          .argusClickable(interaction, shape = shape, label = "Open run") { onOpen(bar.id) }
          .background(stripColor(bar.status, theme).copy(alpha = if (interaction.hovered) 1f else 0.85f), shape),
      )
    }
  }
}

/** "2h ago · Succeeded · 4m 2s · $0.41". */
fun barTooltip(run: RemoteAutomationRun): String =
  listOfNotNull(Labels.timeAgo(run.startedAt), run.status.label, Labels.runDuration(run), run.costUsd?.let { Labels.runCost(run) })
    .joinToString(" · ")

/** A run's outcome colour on the strip; cancelled reads quieter than failed. */
fun stripColor(status: RemoteAutomationRunStatus, theme: ArgusColors): Color = when (status) {
  RemoteAutomationRunStatus.succeeded -> theme.success
  RemoteAutomationRunStatus.failed -> theme.error
  RemoteAutomationRunStatus.skipped -> theme.warning
  RemoteAutomationRunStatus.running, RemoteAutomationRunStatus.queued -> theme.accent
  else -> theme.textMuted
}
