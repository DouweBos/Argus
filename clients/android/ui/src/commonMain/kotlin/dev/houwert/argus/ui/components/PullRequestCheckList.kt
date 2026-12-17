package dev.houwert.argus.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.PullRequestChecks
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.LocalCiCardClock
import java.time.Instant
import kotlinx.coroutines.delay

/**
 * A pull request's checks grouped as GitHub's merge box groups them: failing, in progress, skipped,
 * passed, each a foldable header with its count (failing and in progress open). Scrolling is the
 * caller's: capped inside the merge box, full height on the Checks tab.
 */
@Composable
fun PullRequestCheckList(
  rows: List<CiCardRow>,
  required: Set<String>,
  modifier: Modifier = Modifier,
  /** The row whose run is open beside the list. */
  selected: String? = null,
  /** Which groups the user folded or unfolded; hoisted so it outlives a screen rebuilt by a route change. */
  open: SnapshotStateMap<PullRequestChecks.GroupKind, Boolean> = remember { mutableStateMapOf() },
  onOpen: (CiCardRow) -> Unit,
) {
  val groups = remember(rows) { PullRequestChecks.groups(rows) }
  val now = rememberChecksNow(rows.any { it.status.isActive })
  Column(modifier.fillMaxWidth()) {
    if (groups.isEmpty()) MutedText("No checks ran on this pull request.", Modifier.padding(vertical = 8.dp))
    for (group in groups) {
      val unfolded = open[group.kind] ?: group.kind.startsOpen
      CheckGroupHeader(group.label, unfolded) { open[group.kind] = !unfolded }
      if (unfolded) {
        for (row in group.rows) PullRequestCheckRow(row, row.name in required, now, row.id == selected) { onOpen(row) }
      }
    }
  }
}

@Composable
private fun CheckGroupHeader(label: String, open: Boolean, toggle: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().argusClickable(interaction, label = label, onClick = toggle)
      .background(if (interaction.hovered) theme.bgHover else Color.Transparent)
      .padding(vertical = 7.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(if (open) Icons.chevronDown else Icons.chevronRight, if (open) "Fold" else "Unfold", Modifier.size(14.dp), tint = theme.textMuted)
    Text(label, color = theme.textSecondary, style = argusFont(12, FontWeight.SemiBold), maxLines = 1)
  }
}

/** One check: status icon, `Workflow / Job (event)`, its time or description muted, and Required when branch protection says so. */
@Composable
fun PullRequestCheckRow(row: CiCardRow, required: Boolean, now: Instant, selected: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val opens = PullRequestChecks.target(row)
  val title = PullRequestChecks.title(row)
  Row(
    Modifier.fillMaxWidth()
      .then(if (opens != null) Modifier.argusClickable(interaction, label = title, onClick = onClick) else Modifier)
      .background(if (selected) theme.selection else if (interaction.hovered && opens != null) theme.bgHover else Color.Transparent)
      .padding(start = 20.dp, top = 6.dp, bottom = 6.dp, end = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CiStatusIcon(row.status, size = 16.dp)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
      Text(title, color = theme.text, style = argusFont(13, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
      Text(PullRequestChecks.detail(row, now), color = theme.textMuted, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    if (required) Badge("Required")
    if (opens is PullRequestChecks.Target.Web) Icon(Icons.openExternal, "Opens in the browser", Modifier.size(13.dp), tint = theme.textMuted)
  }
}

/** Now, a minute at a time while checks run (the labels count minutes); the gallery's fixed clock when set. */
@Composable
fun rememberChecksNow(ticking: Boolean): Instant {
  val fixed = LocalCiCardClock.current
  var now by remember { mutableStateOf(fixed ?: Instant.now()) }
  LaunchedEffect(ticking, fixed) {
    if (fixed != null) return@LaunchedEffect run { now = fixed }
    now = Instant.now()
    while (ticking) {
      delay(30_000)
      now = Instant.now()
    }
  }
  return now
}
