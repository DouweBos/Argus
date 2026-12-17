package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.core.pullrequests.PullRequestMergeCells
import dev.houwert.argus.core.pullrequests.PullRequestTimelineFilter
import dev.houwert.argus.core.pullrequests.PullRequestVerdict
import dev.houwert.argus.core.pullrequests.RemoteMergeStrategy
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.Hairline
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.ProgressLine
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.BrandIcons
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/** "Can this merge?": the verdict with its primary action, then Checks, Reviews and Comments. */
@Composable
internal fun PullRequestMergeBox(model: PullRequestDetailModel, detail: RemotePullRequestDetail) {
  val theme = ArgusTheme.colors
  val verdict = PullRequestVerdict.of(detail)
  val cells = PullRequestMergeCells.of(detail)
  val (checksUnfolded, toggleChecks) = rememberMergeBoxChecksToggle(model)
  val tone = when (verdict.tone) {
    PullRequestVerdict.Tone.Success -> Tone.Success
    PullRequestVerdict.Tone.Warning -> Tone.Warning
    PullRequestVerdict.Tone.Danger -> Tone.Danger
    PullRequestVerdict.Tone.Muted -> Tone.Muted
    PullRequestVerdict.Tone.Accent -> Tone.Accent
    PullRequestVerdict.Tone.Merged -> Tone.PrMerged
  }
  Card {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
      Box(Modifier.size(32.dp).background(tone.soft(theme), CircleShape), contentAlignment = Alignment.Center) {
        Icon(verdict.icon.vector, null, Modifier.size(16.dp), tint = tone.color(theme))
      }
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(verdict.headline, color = theme.text, style = argusFont(14, FontWeight.SemiBold))
        Text(verdict.reason, color = theme.textSecondary, style = argusFont(12))
      }
      verdict.action?.let { VerdictAction(model, detail, it) }
    }
    if (PullRequestVerdict.offersBypass(detail, hasControl()) && !model.busy) {
      Row(Modifier.padding(start = 44.dp)) { BypassButton(model) }
    }
    Hairline()
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      MergeCell(
        "Checks", cells.checks, Modifier.weight(1f), progress = if (cells.total > 0) cells.passed.toFloat() / cells.total else null,
        unfolded = checksUnfolded.takeIf { detail.checks.isNotEmpty() }, onClick = toggleChecks,
      )
      CellDivider()
      MergeCell("Reviews", cells.reviews, Modifier.weight(1f)) { model.scrollTo(PullRequestDetailModel.COMMENTS) }
      CellDivider()
      MergeCell("Comments", cells.comments, Modifier.weight(1f)) {
        if ((detail.unresolvedThreads ?: 0.0) > 0) model.filter = PullRequestTimelineFilter.Unresolved
        model.scrollTo(PullRequestDetailModel.COMMENTS)
      }
    }
    if (checksUnfolded && detail.checks.isNotEmpty()) {
      Hairline()
      MergeBoxChecks(model, detail)
    }
  }
}

private val PullRequestVerdict.Icon.vector: ImageVector
  get() = when (this) {
    PullRequestVerdict.Icon.Check -> Icons.done
    PullRequestVerdict.Icon.Cross -> Icons.close
    PullRequestVerdict.Icon.Pending -> Icons.clock
    PullRequestVerdict.Icon.Pencil -> Icons.pencil
    PullRequestVerdict.Icon.Merge -> BrandIcons.merge
  }

@Composable
private fun VerdictAction(model: PullRequestDetailModel, detail: RemotePullRequestDetail, action: PullRequestVerdict.Action) {
  val control = hasControl()
  when (action) {
    PullRequestVerdict.Action.ViewChecks -> Btn("View checks", tone = ButtonTone.Secondary, small = true, hugs = true) { model.tab = PullRequestTab.Checks }
    PullRequestVerdict.Action.Merge -> if (control) MergeButton(model)
    PullRequestVerdict.Action.ReadyForReview ->
      if (control) Btn("Ready for review", small = true, hugs = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.Ready }
    PullRequestVerdict.Action.Reopen ->
      if (control) Btn("Reopen", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.Reopen }
    PullRequestVerdict.Action.DeleteBranch ->
      if (control) Btn("Delete branch", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.DeleteBranch }
    // Only a host that has the repo as a project can start the session.
    PullRequestVerdict.Action.ResolveInSession ->
      if (control && detail.repoRoot != null) Btn("Resolve in a session", small = true, hugs = true, busy = model.busy, enabled = !model.busy) { model.resolveConflicts() }
  }
}

/** "Bypass rules and merge" with the remembered strategy; the confirmation names it. */
@Composable
private fun BypassButton(model: PullRequestDetailModel) {
  val app = LocalAppStore.current
  Btn("Bypass rules and merge", tone = ButtonTone.Danger, small = true, hugs = true) {
    model.prompt = PullRequestPrompt.Merge(RemoteMergeStrategy.of(app.preferences.string(RemoteMergeStrategy.PREFERENCE_KEY)), bypass = true)
  }
}

/** Merge as a split button: the remembered strategy, the others behind the chevron. */
@Composable
private fun MergeButton(model: PullRequestDetailModel) {
  val app = LocalAppStore.current
  val theme = ArgusTheme.colors
  var strategy by remember { mutableStateOf(RemoteMergeStrategy.of(app.preferences.string(RemoteMergeStrategy.PREFERENCE_KEY))) }
  var picking by remember { mutableStateOf(false) }
  Row(verticalAlignment = Alignment.CenterVertically) {
    Btn(if (model.busy) "Merging" else "Merge", small = true, hugs = true, icon = BrandIcons.merge, enabled = !model.busy) {
      model.prompt = PullRequestPrompt.Merge(strategy)
    }
    Box {
      IconBtn(Icons.chevronDown, "Merge strategy, ${strategy.label}", tint = theme.text, enabled = !model.busy) { picking = true }
      DropdownMenu(picking, { picking = false }, containerColor = theme.surface) {
        for (option in RemoteMergeStrategy.entries) {
          DropdownMenuItem(
            { Text(option.label, style = argusFont(14)) },
            {
              picking = false
              strategy = option
              app.preferences.set(option.wire, RemoteMergeStrategy.PREFERENCE_KEY)
            },
            trailingIcon = if (option == strategy) ({ Icon(Icons.check, "Selected", tint = theme.accent) }) else null,
          )
        }
      }
    }
  }
}

@Composable
private fun MergeCell(title: String, value: String, modifier: Modifier, progress: Float? = null, unfolded: Boolean? = null, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Column(
    modifier.argusClickable(interaction, label = "$title, $value", onClick = onClick).padding(vertical = 4.dp),
    verticalArrangement = Arrangement.spacedBy(3.dp),
  ) {
    Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(title, color = theme.textMuted, style = argusFont(11, FontWeight.Medium))
      // The Checks cell unfolds its list in place, as GitHub's merge box does.
      if (unfolded != null) {
        Icon(if (unfolded) Icons.chevronDown else Icons.chevronRight, if (unfolded) "Fold checks" else "Unfold checks", Modifier.size(12.dp), tint = theme.textMuted)
      }
    }
    Text(value, color = theme.text, style = argusFont(13))
    if (progress != null) ProgressLine(progress, Modifier.padding(top = 2.dp))
  }
}

@Composable
private fun CellDivider() {
  Box(Modifier.width(0.5.dp).fillMaxHeight().background(ArgusTheme.colors.border))
}
