package dev.houwert.argus.ui.transcript

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.CiCardEntry
import dev.houwert.argus.core.ci.CiCards
import dev.houwert.argus.core.ci.CiCards.isActive
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiCardUnavailable
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.CiStatusIcon
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.components.tone
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import java.time.Instant
import kotlinx.coroutines.delay

/** How a run card opens: the run, one of its jobs, or the run on GitHub when it can't be read. */
class CiCardActions(
  val open: () -> Unit,
  val openRow: (CiCardRow) -> Unit,
  val openOnGitHub: (() -> Unit)?,
)

/**
 * A GitHub Actions run, live: its status, workflow and number, how long it has taken, then its jobs,
 * failed first, capped at five. A finished run that went well folds its jobs away; a card that
 * can't read its run is one compact row. [label] is the link's text, for those rows.
 */
@Composable
fun CiRunCardView(entry: CiCardEntry<CiRunCard>, label: String, actions: CiCardActions, modifier: Modifier = Modifier, initiallyExpanded: Boolean = false) {
  val card = entry.card
  val run = card.run
  val unavailable = card.unavailable.takeIf { it != CiCardUnavailable.rateLimited || run == null }
  if (run == null || unavailable != null) return UnavailableRow(unavailable, label, run?.status, actions.openOnGitHub, modifier)
  val now = rememberTick(card.isActive && !entry.stale, entry.readAt)
  val rows = remember(card) { CiCards.rows(card) }
  var expanded by rememberSaveable(run.id) { mutableStateOf(initiallyExpanded) }
  val folded = CiCards.folds(run) && rows.isNotEmpty()
  Card(modifier, onClick = actions.open) {
    Header(CiStatusIconFor(run.status), "${run.workflowName} #${run.number.toInt()}", CiCards.elapsed(run, now), entry)
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(run.title, color = ArgusTheme.colors.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(CiCards.subtitle(run), color = ArgusTheme.colors.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    if (run.status.isActive && rows.isNotEmpty()) ProgressLine(rows, "job")
    when {
      run.status == CiStatus.queued && rows.isEmpty() -> Note("Waiting for a runner")
      folded && !expanded -> ToggleRow(CiCards.foldedLabel(run, rows.size), expanded = false) { expanded = true }
      else -> CiCardRows(rows, now, expanded, "job", actions.openRow, folded) { expanded = it }
    }
  }
}

/** The pull request card's live checks: the same rows and bar as a run's jobs, under its own line. */
@Composable
fun CiCheckRowsView(entry: CiCardEntry<CiChecksCard>, initiallyExpanded: Boolean = false, openRow: (CiCardRow) -> Unit) {
  val card = entry.card
  if (card.unavailable != null && card.unavailable != CiCardUnavailable.rateLimited) return
  // All passing: the pull request's own line already says "Checks passed".
  if (card.rows.none { it.status.isActive || it.status == CiStatus.failure }) return
  val now = rememberTick(card.isActive && !entry.stale, entry.readAt)
  var expanded by rememberSaveable(card.repo, card.number) { mutableStateOf(initiallyExpanded) }
  Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (card.isActive || entry.stale) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.weight(1f)) { if (card.isActive) ProgressLine(card.rows, "check") }
        if (entry.stale) Text(CiCards.updatedLabel(entry.readAt, wallNow()), color = ArgusTheme.colors.textMuted, style = argusFont(11))
      }
    }
    CiCardRows(card.rows, now, expanded, "check", openRow) { expanded = it }
  }
}

/** The run's icon, its queued clock pulsing while it waits. */
@Composable
private fun CiStatusIconFor(status: CiStatus): @Composable () -> Unit = {
  if (status == CiStatus.queued) {
    val pulse by rememberInfiniteTransition(label = "queued").animateFloat(
      1f, 0.35f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "queued-alpha",
    )
    CiStatusIcon(status, Modifier.alpha(pulse), size = 16.dp)
  } else {
    CiStatusIcon(status, size = 16.dp)
  }
}

@Composable
private fun Header(icon: @Composable () -> Unit, title: String, elapsed: String?, entry: CiCardEntry<*>) {
  val theme = ArgusTheme.colors
  Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    icon()
    Text(title, Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (entry.stale) Text(CiCards.updatedLabel(entry.readAt, wallNow()), color = theme.textMuted, style = argusFont(11), maxLines = 1)
    elapsed?.let { Text(it, color = theme.textSecondary, style = argusFont(12), maxLines = 1) }
  }
}

/** One segment per job coloured by its state, and "3 of 7 jobs done". */
@Composable
private fun ProgressLine(rows: List<CiCardRow>, noun: String) {
  val theme = ArgusTheme.colors
  Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    Row(Modifier.weight(1f).height(4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
      for (row in rows) {
        val color = when (row.status) {
          CiStatus.queued -> theme.bgTertiary
          CiStatus.inProgress -> theme.warning.copy(alpha = 0.55f)
          else -> row.status.tone.color(theme)
        }
        Box(Modifier.weight(1f).height(4.dp).background(color, RoundedCornerShape(2.dp)))
      }
    }
    Text(CiCards.progressLabel(rows, noun), color = theme.textMuted, style = argusFont(11), maxLines = 1)
  }
}

@Composable
private fun CiCardRows(
  rows: List<CiCardRow>,
  now: Instant,
  expanded: Boolean,
  noun: String,
  openRow: (CiCardRow) -> Unit,
  folded: Boolean = false,
  setExpanded: (Boolean) -> Unit,
) {
  val (shown, hidden) = CiCards.shown(rows, expanded)
  Column {
    for (row in shown) JobRow(row, now) { openRow(row) }
    if (hidden > 0) ToggleRow(CiCards.moreLabel(hidden, noun), expanded = false) { setExpanded(true) }
    if (CiCards.showsFewer(rows.size, folded, expanded)) ToggleRow("Show fewer", expanded = true) { setExpanded(false) }
  }
}

/** A job or check: its icon, name and duration, and the step it's on or failed at. */
@Composable
private fun JobRow(row: CiCardRow, now: Instant, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth()
      .argusClickable(rememberInteraction(), shape = RoundedCornerShape(4.dp), label = row.name, onClick = onClick)
      .padding(vertical = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CiStatusIcon(row.status, size = 14.dp)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
      Text(row.name, color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
      CiCards.rowDetail(row)?.let {
        Text(it, color = if (row.status == CiStatus.failure) theme.error else theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
    CiCards.rowDuration(row, now)?.let { Text(it, color = theme.textMuted, style = argusFont(11), maxLines = 1) }
  }
}

/** "N more jobs", "7 jobs passed" or "Show fewer": expands or folds the rows in place, never opens the run. */
@Composable
private fun ToggleRow(label: String, expanded: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.argusClickable(rememberInteraction(), shape = RoundedCornerShape(4.dp), label = label, onClick = onClick).padding(vertical = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(label, color = theme.accent, style = argusFont(12))
    Icon(if (expanded) Icons.chevronUp else Icons.chevronRight, null, Modifier.size(12.dp), tint = theme.accent)
  }
}

@Composable
private fun Note(text: String) {
  Text(text, color = ArgusTheme.colors.textMuted, style = argusFont(12))
}

/** `gh` missing, or the run out of reach: the link's text, why, and Open on GitHub. */
@Composable
private fun UnavailableRow(reason: CiCardUnavailable?, label: String, status: CiStatus?, openOnGitHub: (() -> Unit)?, modifier: Modifier) {
  val theme = ArgusTheme.colors
  val message = when (reason) {
    CiCardUnavailable.noGh -> "Sign in to gh to follow this run"
    CiCardUnavailable.rateLimited -> "Can't read this run right now"
    else -> "Can't read this run"
  }
  Row(
    modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 2.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (reason == CiCardUnavailable.noGh && status != null) CiStatusIcon(status, size = 14.dp)
    else Icon(Icons.actions, null, Modifier.size(14.dp), tint = theme.textMuted)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
      Text(label, color = if (reason == CiCardUnavailable.noGh) theme.textSecondary else theme.textMuted, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(message, color = theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    if (openOnGitHub != null) {
      Text(
        "Open on GitHub",
        Modifier.argusClickable(rememberInteraction(), shape = RoundedCornerShape(4.dp), label = "Open on GitHub", onClick = openOnGitHub)
          .padding(horizontal = 4.dp, vertical = 4.dp),
        color = theme.accent, style = argusFont(12, FontWeight.Medium), maxLines = 1,
      )
    }
  }
}

/** Now, every second while [ticking]; frozen at [readAt] otherwise, so a stale card stops ticking. */
@Composable
private fun rememberTick(ticking: Boolean, readAt: Instant): Instant {
  val fixed = LocalCiCardClock.current
  var now by remember { mutableStateOf(fixed ?: Instant.now()) }
  LaunchedEffect(ticking, readAt, fixed) {
    if (fixed != null) return@LaunchedEffect run { now = fixed }
    now = if (ticking) Instant.now() else maxOf(readAt, now)
    while (ticking) {
      delay(1_000)
      now = Instant.now()
    }
  }
  return now
}

@Composable
private fun wallNow(): Instant = LocalCiCardClock.current ?: Instant.now()

/** A fixed clock for the gallery, so its durations don't drift between renders; unset, the cards tick. */
val LocalCiCardClock = androidx.compose.runtime.staticCompositionLocalOf<Instant?> { null }
