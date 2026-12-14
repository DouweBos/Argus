package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.PullRequestTimelineFilter
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PersonAvatar
import dev.houwert.argus.ui.components.PullRequestBody
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.QuietTab
import dev.houwert.argus.ui.components.ReactionsRow
import dev.houwert.argus.ui.components.SegmentedControl
import dev.houwert.argus.ui.components.StripCard
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.MarkdownView

/**
 * Overview: the main column (merge box, description, comments) and the sidebar. Two columns on a
 * wide desktop window; otherwise one, with the sidebar as compact chips (desktop) or a Details section (phone).
 */
@Composable
internal fun PullRequestOverview(model: PullRequestDetailModel, detail: RemotePullRequestDetail, wide: Boolean) {
  if (wide) {
    Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
      Box(Modifier.weight(1f)) {
        MainColumn(model, detail, Modifier.widthIn(max = 760.dp).fillMaxWidth(), sidebar = SidebarPlacement.Beside)
      }
      PullRequestSidebar(model, detail, Modifier.width(260.dp))
    }
  } else {
    val desktop = LocalPullRequestDesktop.current
    MainColumn(model, detail, Modifier.fillMaxWidth(), sidebar = if (desktop) SidebarPlacement.Chips else SidebarPlacement.Details)
  }
}

private enum class SidebarPlacement { Beside, Chips, Details }

@Composable
private fun MainColumn(model: PullRequestDetailModel, detail: RemotePullRequestDetail, modifier: Modifier, sidebar: SidebarPlacement) {
  val control = hasControl()
  Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
    PullRequestMergeBox(model, detail)
    if (sidebar == SidebarPlacement.Chips) PullRequestSidebarChips(model, detail)
    Description(model, detail, control)
    if (sidebar == SidebarPlacement.Details) {
      Text("Details", color = ArgusTheme.colors.text, style = argusFont(15, FontWeight.SemiBold))
      Card { PullRequestSidebar(model, detail, Modifier.fillMaxWidth()) }
    }
    CommentsHeader(model)
    if (control) Composer(model, detail)
    PullRequestTimelineView(model, detail, control)
  }
}

/** The body in full, never folded, under a strip saying who last edited it; reactions under it. */
@Composable
private fun Description(model: PullRequestDetailModel, detail: RemotePullRequestDetail, control: Boolean) {
  val theme = ArgusTheme.colors
  if (detail.bodyBlocks.isNullOrEmpty() && detail.body.isBlank()) {
    MutedText("No description provided.")
    return
  }
  val editedBy = detail.lastEditedBy
  val editedAt = detail.lastEditedAt
  StripCard(header = {
    PersonAvatar(editedBy ?: detail.author, if (editedBy == null || editedBy == detail.author) detail.authorAvatarUrl else null, size = 18.dp)
    Text(
      if (editedBy != null && editedAt != null) "Last edited by $editedBy ${PullRequestLabels.relative(editedAt)}" else "${detail.author ?: "Someone"} opened this",
      Modifier.weight(1f), color = theme.textSecondary, style = argusFont(12),
    )
  }) {
    PullRequestBody(detail.bodyBlocks, detail.body)
    ReactionsRow(
      detail.reactions.orEmpty(),
      if (control && detail.nodeId != null) { content, reacted -> model.react(detail.nodeId, content, reacted) } else null,
    )
  }
}

@Composable
private fun CommentsHeader(model: PullRequestDetailModel) {
  Row(
    Modifier.fillMaxWidth().onGloballyPositioned { model.place(PullRequestDetailModel.COMMENTS, it) },
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text("Comments", Modifier.weight(1f), color = ArgusTheme.colors.text, style = argusFont(15, FontWeight.SemiBold))
    SegmentedControl(model.filter, PullRequestTimelineFilter.entries.map { it to it.label }, Modifier.widthIn(max = 260.dp)) { model.filter = it }
  }
}

/** Above the timeline, as on GitHub: Write / Preview, then Comment and, while open, Close beside it. */
@Composable
private fun Composer(model: PullRequestDetailModel, detail: RemotePullRequestDetail) {
  var preview by rememberSaveable { mutableStateOf(false) }
  val open = !detail.merged && !detail.state.equals("CLOSED", ignoreCase = true)
  Card {
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      QuietTab("Write", !preview) { preview = false }
      QuietTab("Preview", preview) { preview = true }
    }
    if (preview) {
      if (model.draft.isBlank()) MutedText("Nothing to preview.") else MarkdownView(model.draft, baseSize = 14)
    } else {
      ThemedTextField(model.draft, { model.draft = it }, "Leave a comment", multiline = true, lines = 3..10)
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
      if (open) {
        Btn("Close pull request", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.Close }
      }
      Btn(if (model.busy) "Working" else "Comment", small = true, hugs = true, enabled = !model.busy && model.draft.isNotBlank()) { model.comment() }
    }
  }
}
