package dev.houwert.argus.ui.automations

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.isSecondaryPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.RunOutcome
import dev.houwert.argus.core.automations.isActive
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** The Overview's Runs: a header with the count, then a row per run. Without control nothing can be cancelled or deleted. */
@Composable
fun AutomationRunsSection(
  runs: List<RemoteAutomationRun>,
  hasControl: Boolean,
  onOpen: (RemoteAutomationRun) -> Unit,
  onCancel: (RemoteAutomationRun) -> Unit,
  onDelete: (RemoteAutomationRun) -> Unit,
) {
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    OverviewSectionTitle("Runs", runs.size)
    SettingsGroup {
      for (run in runs.sortedByDescending { it.startedAt }) {
        AutomationRunRow(
          run, onClick = { onOpen(run) },
          onCancel = if (hasControl && run.isActive) ({ onCancel(run) }) else null,
          onDelete = if (hasControl && !run.isActive) ({ onDelete(run) }) else null,
        )
      }
    }
  }
}

/**
 * One run: its outcome icon, when (the full date on hover), what triggered it with the issue or
 * PR as a pill, what it came to, and its duration and cost. Cancel shows inline while it runs;
 * Delete lives only in the row's context menu (long-press, or right-click on a desktop).
 */
@Composable
fun AutomationRunRow(
  run: RemoteAutomationRun,
  onClick: () -> Unit,
  onCancel: (() -> Unit)? = null,
  onDelete: (() -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  var menu by remember { mutableStateOf(false) }
  Box {
    Row(
      Modifier
        .fillMaxWidth()
        .heightIn(min = ArgusMetrics.minTouchTarget)
        .then(if (onDelete != null) Modifier.onSecondaryClick { menu = true } else Modifier)
        .argusClickable(interaction, label = "Open run", longClickLabel = "Run actions", onLongClick = onDelete?.let { { menu = true } }, onClick = onClick)
        .padding(horizontal = 14.dp, vertical = 10.dp),
      horizontalArrangement = Arrangement.spacedBy(10.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      OutcomeIcon(run.status)
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
          RunTime(run.startedAt)
          Text(
            run.triggerLabel ?: run.triggerReason, Modifier.weight(1f, fill = false), color = theme.textSecondary,
            style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis,
          )
          run.triggerItem?.let { Badge(it, tone = Tone.Accent) }
        }
        Text(
          RunOutcome.text(run), color = if (run.status == RemoteAutomationRunStatus.failed) theme.error else theme.text,
          style = argusFont(14), maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
      }
      if (onCancel != null) {
        Btn("Cancel", tone = ButtonTone.Danger, small = true, hugs = true, onClick = onCancel)
      } else {
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
          val figure = argusFont(11, mono = true)
          Text(Labels.runDuration(run), color = theme.textSecondary, style = figure)
          if (run.costUsd != null) Text(Labels.runCost(run), color = theme.textSecondary, style = figure)
        }
      }
    }
    if (onDelete != null) {
      DropdownMenu(menu, { menu = false }, containerColor = theme.surface) {
        DropdownMenuItem(
          text = { Text("Delete", color = theme.error) }, leadingIcon = { Icon(Icon.trash, null, tint = theme.error) },
          onClick = {
            menu = false
            onDelete()
          },
        )
      }
    }
  }
}

@Composable
private fun OutcomeIcon(status: RemoteAutomationRunStatus) {
  val theme = ArgusTheme.colors
  if (status == RemoteAutomationRunStatus.running || status == RemoteAutomationRunStatus.queued) {
    Box(Modifier.size(18.dp), contentAlignment = Alignment.Center) { StatusDot(Tone.Accent, pulse = true) }
    return
  }
  val icon = when (status) {
    RemoteAutomationRunStatus.succeeded -> Icon.ciSuccess
    RemoteAutomationRunStatus.failed -> Icon.ciFailure
    RemoteAutomationRunStatus.skipped -> Icon.ciSkipped
    else -> Icon.ciCancelled
  }
  Icon(icon, null, Modifier.size(18.dp), tint = stripColor(status, theme))
}

/** "2h ago", with the full date on hover. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RunTime(startedAt: Double) {
  val full = Instant.ofEpochMilli(startedAt.toLong()).atZone(ZoneId.systemDefault())
    .format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT))
  TooltipBox(TooltipDefaults.rememberPlainTooltipPositionProvider(), { PlainTooltip { Text(full) } }, rememberTooltipState()) {
    Text(Labels.timeAgo(startedAt), color = ArgusTheme.colors.text, style = argusFont(13), maxLines = 1)
  }
}

/** A right-click, where there is a mouse. */
private fun Modifier.onSecondaryClick(action: () -> Unit): Modifier = pointerInput(Unit) {
  awaitPointerEventScope {
    while (true) {
      val event = awaitPointerEvent(PointerEventPass.Initial)
      if (event.buttons.isSecondaryPressed) {
        event.changes.forEach { it.consume() }
        action()
      }
    }
  }
}
