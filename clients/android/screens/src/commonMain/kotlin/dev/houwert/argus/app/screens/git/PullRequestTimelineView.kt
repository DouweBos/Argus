package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.background
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.PullRequestTimeline
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommit
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.MenuAction
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.OverflowMenu
import dev.houwert.argus.ui.components.PersonAvatar
import dev.houwert.argus.ui.components.PullRequestBody
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.RailGutter
import dev.houwert.argus.ui.components.RailKnot
import dev.houwert.argus.ui.components.ReactionsRow
import dev.houwert.argus.ui.components.StripCard
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.components.timelineRail
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * Comments and reviews as cards and commits as rows, oldest first, on a thin rail, with the "New"
 * divider above what came since the last visit. Never folds or truncates anything.
 */
@Composable
internal fun PullRequestTimelineView(model: PullRequestDetailModel, detail: RemotePullRequestDetail, control: Boolean) {
  val timeline = PullRequestTimeline.of(detail, model.filter, model.pinnedVisit)
  if (timeline.entries.isEmpty()) {
    MutedText(if (detail.comments.isEmpty() && detail.commits.isNullOrEmpty()) "No comments yet." else "Nothing matches this filter.")
    return
  }
  Column(Modifier.fillMaxWidth().timelineRail(ArgusTheme.colors.border, inset = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
    timeline.entries.forEachIndexed { index, entry ->
      if (index == timeline.newIndex) NewDivider(Modifier.onGloballyPositioned { model.place(PullRequestDetailModel.NEW, it) })
      when (entry) {
        is PullRequestTimeline.Entry.Comment -> CommentCard(model, detail, entry.comment, control)
        is PullRequestTimeline.Entry.Commits -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
          for (commit in entry.commits) CommitRailRow(model, commit)
        }
      }
    }
  }
}

@Composable
private fun NewDivider(modifier: Modifier) {
  val theme = ArgusTheme.colors
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    Box(Modifier.weight(1f).height(1.dp).background(theme.error))
    Text("New", color = theme.error, style = argusFont(11, FontWeight.SemiBold))
  }
}

@Composable
private fun CommentCard(model: PullRequestDetailModel, detail: RemotePullRequestDetail, comment: RemotePullRequestComment, control: Boolean) {
  val theme = ArgusTheme.colors
  val clipboard = LocalClipboardManager.current
  val link = comment.url ?: detail.url
  StripCard(header = {
    PersonAvatar(comment.author, comment.authorAvatarUrl, size = 18.dp)
    Text(comment.author ?: "Someone", color = theme.text, style = argusFont(12, FontWeight.SemiBold), maxLines = 1)
    Text(PullRequestLabels.relative(comment.createdAt), Modifier.weight(1f), color = theme.textMuted, style = argusFont(12), maxLines = 1)
    if (comment.isAuthor == true) Badge("Author")
    reviewBadge(comment.reviewState)?.let { (label, tone) -> Badge(label, tone = tone) }
    OverflowMenu(
      "More",
      listOf(
        MenuAction("Copy link", Icons.link) { clipboard.setText(AnnotatedString(link)) },
        MenuAction("Quote reply", Icons.reply) { model.quote(comment.body) },
        MenuAction(PullRequestLabels.openOn(detail.url), Icons.openExternal) { model.open(link) },
      ).filter { control || it.icon != Icons.reply },
      compact = LocalPullRequestDesktop.current,
    )
  }) {
    if (comment.bodyBlocks.isNullOrEmpty() && comment.body.isBlank()) MutedText("No comment.")
    else PullRequestBody(comment.bodyBlocks, comment.body, baseSize = 13)
    for (inline in comment.inlineComments.orEmpty()) {
      val interaction = rememberInteraction()
      val where = listOfNotNull(inline.path, inline.line?.toInt()?.toString()).joinToString(":")
      Row(
        Modifier.fillMaxWidth().argusClickable(interaction, label = "View $where") { model.open(inline.url) }.padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(where, color = theme.textSecondary, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
        Text(
          inline.body.lineSequence().firstOrNull { it.isNotBlank() }.orEmpty(), Modifier.weight(1f),
          color = if (inline.isResolved) theme.textMuted else theme.text, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        Text("View", color = theme.accent, style = argusFont(12, FontWeight.Medium))
      }
    }
    ReactionsRow(
      comment.reactions.orEmpty(),
      if (control) { content, reacted -> model.react(comment.id, content, reacted) } else null,
    )
  }
}

private fun reviewBadge(state: String?): Pair<String, Tone>? = when (state) {
  "APPROVED" -> "Approved" to Tone.Success
  "CHANGES_REQUESTED" -> "Changes requested" to Tone.Danger
  "COMMENTED" -> "Reviewed" to Tone.Muted
  "DISMISSED" -> "Dismissed" to Tone.Muted
  else -> null
}

/** A commit on the rail itself: its knot, who, what, when, and the short SHA to copy. */
@Composable
private fun CommitRailRow(model: PullRequestDetailModel, commit: RemotePullRequestCommit) {
  val theme = ArgusTheme.colors
  val clipboard = LocalClipboardManager.current
  val interaction = rememberInteraction()
  Row(
    // The knot is 22dp wide and centred on the rail, which runs [RailGutter]/2 in from the 14dp inset.
    Modifier.fillMaxWidth().padding(start = 14.dp + RailGutter / 2 - 11.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    RailKnot(Icons.commit)
    PersonAvatar(commit.author, commit.authorAvatarUrl, size = 16.dp)
    Text(
      commit.subject, Modifier.weight(1f).argusClickable(interaction, label = commit.subject) { model.open(commit.url) },
      color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
    Text(PullRequestLabels.relative(commit.date), color = theme.textMuted, style = argusFont(11), maxLines = 1)
    Text(commit.shortOid, color = theme.textSecondary, style = argusFont(11, mono = true))
    IconBtn(Icons.copy, "Copy ${commit.shortOid}", size = 14.dp, tint = theme.textMuted, compact = LocalPullRequestDesktop.current) { clipboard.setText(AnnotatedString(commit.oid)) }
  }
}
