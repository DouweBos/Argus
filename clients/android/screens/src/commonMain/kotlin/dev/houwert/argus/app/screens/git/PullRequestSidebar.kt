package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.PullRequestTimeline
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestLink
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestPerson
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Chip
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.Hairline
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PersonAvatar
import dev.houwert.argus.ui.components.PullRequestStateIcon
import dev.houwert.argus.ui.components.SidebarSection
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/** Activity, people, labels, links, the branch and the lifecycle actions, divided by hairlines. */
@Composable
internal fun PullRequestSidebar(model: PullRequestDetailModel, detail: RemotePullRequestDetail, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val control = hasControl()
  val open = !detail.merged && !detail.state.equals("CLOSED", ignoreCase = true)
  val reviewers = detail.reviewers.orEmpty()
  Column(modifier) {
    SidebarSection("Activity", empty = false) {
      val activity = PullRequestTimeline.activity(detail, model.pinnedVisit)
      val interaction = rememberInteraction()
      val canJump = PullRequestTimeline.of(detail, model.filter, model.pinnedVisit).newIndex != null
      Text(
        activity,
        if (canJump) Modifier.argusClickable(interaction, label = activity) { model.scrollTo(PullRequestDetailModel.NEW) } else Modifier,
        color = if (canJump) theme.accent else theme.textSecondary, style = argusFont(13),
      )
    }
    Hairline()
    SidebarSection("Reviewers", empty = reviewers.isEmpty()) {
      for (reviewer in reviewers) {
        PersonRow(reviewer.login, reviewer.avatarUrl) { ReviewerState(reviewer.state) }
      }
    }
    Hairline()
    People("Assignees", detail.assignees.orEmpty())
    Hairline()
    SidebarSection("Labels", empty = detail.labels.isNullOrEmpty()) {
      FlowRow(spacing = 4.dp, rowSpacing = 4.dp, packed = true) { for (label in detail.labels.orEmpty()) Chip(label) }
    }
    Hairline()
    SidebarSection("Linked issues", empty = detail.linkedIssues.isNullOrEmpty()) {
      for (issue in detail.linkedIssues.orEmpty()) {
        LinkRow(issue.identifier + (issue.title?.let { " $it" } ?: ""), { Icon(Icons.issue, null, Modifier.size(14.dp), tint = theme.accent) }) {
          model.open(issue.argusUrl ?: issue.url)
        }
      }
    }
    Hairline()
    Stacked(model, "Stacked on", detail.stackedOn.orEmpty())
    Hairline()
    Stacked(model, "Stacked by", detail.stackedBy.orEmpty())
    Hairline()
    SidebarSection("Branch", empty = false) {
      val clipboard = LocalClipboardManager.current
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(detail.headRef, Modifier.weight(1f), color = theme.text, style = argusFont(12, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
        IconBtn(Icons.copy, "Copy branch name", size = 14.dp, tint = theme.textMuted) { clipboard.setText(AnnotatedString(detail.headRef)) }
      }
      if (LocalPullRequestDesktop.current && control && open && detail.repoRoot != null && detail.headRefExists != false) {
        Btn("Check out in a session", tone = ButtonTone.Secondary, small = true, hugs = true, enabled = !model.busy) { model.checkOut(detail) }
      }
    }
    Hairline()
    SidebarSection("Participants", empty = detail.participants.isNullOrEmpty()) {
      FlowRow(spacing = 4.dp, rowSpacing = 4.dp, packed = true) {
        for (person in detail.participants.orEmpty()) PersonAvatar(person.login, person.avatarUrl, size = 22.dp)
      }
    }
    if (control && open) {
      Hairline()
      Column(Modifier.padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (detail.isDraft) Btn("Mark ready for review", tone = ButtonTone.Secondary, small = true, fills = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.Ready }
        Btn("Close pull request", tone = ButtonTone.Danger, small = true, fills = true, enabled = !model.busy) { model.prompt = PullRequestPrompt.Close }
      }
    }
  }
}

/** The sidebar folded into one row of chips under the merge box, for a narrow desktop window. */
@Composable
internal fun PullRequestSidebarChips(model: PullRequestDetailModel, detail: RemotePullRequestDetail) {
  val clipboard = LocalClipboardManager.current
  val newIndex = PullRequestTimeline.of(detail, model.filter, model.pinnedVisit).newIndex
  FlowRow(spacing = 6.dp, rowSpacing = 6.dp, packed = true) {
    Chip(
      PullRequestTimeline.activity(detail, model.pinnedVisit), icon = Icons.clock,
      onClick = if (newIndex != null) ({ model.scrollTo(PullRequestDetailModel.NEW) }) else null,
    )
    for (reviewer in detail.reviewers.orEmpty()) {
      Chip(reviewer.login, icon = reviewerIcon(reviewer.state), tone = reviewerTone(reviewer.state)) { model.scrollTo(PullRequestDetailModel.COMMENTS) }
    }
    for (label in detail.labels.orEmpty()) Chip(label)
    for (issue in detail.linkedIssues.orEmpty()) Chip(issue.identifier, icon = Icons.issue) { model.open(issue.argusUrl ?: issue.url) }
    for (link in detail.stackedOn.orEmpty() + detail.stackedBy.orEmpty()) {
      Chip("#${link.number.toInt()}", icon = Icons.pullRequest) { model.openPullRequest(link.repo, link.number.toInt()) }
    }
    Chip(detail.headRef, icon = Icons.branch, mono = true, contentDescription = "Copy ${detail.headRef}") { clipboard.setText(AnnotatedString(detail.headRef)) }
  }
}

@Composable
private fun People(title: String, people: List<RemotePullRequestPerson>) {
  SidebarSection(title, empty = people.isEmpty()) {
    for (person in people) PersonRow(person.login, person.avatarUrl) {}
  }
}

@Composable
private fun PersonRow(login: String, avatarUrl: String?, trailing: @Composable () -> Unit) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    PersonAvatar(login, avatarUrl, size = 18.dp)
    Text(login, Modifier.weight(1f), color = ArgusTheme.colors.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
    trailing()
  }
}

@Composable
private fun ReviewerState(state: String) {
  val theme = ArgusTheme.colors
  val icon = reviewerIcon(state)
  if (icon == null) MutedText(if (state == "REQUESTED") "requested" else state.lowercase().replace('_', ' '), maxLines = 1)
  else Icon(icon, reviewerLabel(state), Modifier.size(14.dp), tint = (reviewerTone(state) ?: Tone.Muted).color(theme))
}

private fun reviewerIcon(state: String) = when (state) {
  "APPROVED" -> Icons.check
  "CHANGES_REQUESTED" -> Icons.close
  "COMMENTED" -> Icons.chat
  else -> null
}

private fun reviewerTone(state: String) = when (state) {
  "APPROVED" -> Tone.Success
  "CHANGES_REQUESTED" -> Tone.Danger
  else -> null
}

private fun reviewerLabel(state: String) = when (state) {
  "APPROVED" -> "Approved"
  "CHANGES_REQUESTED" -> "Changes requested"
  else -> "Commented"
}

@Composable
private fun Stacked(model: PullRequestDetailModel, title: String, links: List<RemotePullRequestLink>) {
  SidebarSection(title, empty = links.isEmpty()) {
    for (link in links) {
      val state = when {
        link.state.equals("MERGED", ignoreCase = true) -> SessionPullRequestState.merged
        link.state.equals("CLOSED", ignoreCase = true) -> SessionPullRequestState.closed
        link.isDraft -> SessionPullRequestState.draft
        else -> SessionPullRequestState.open
      }
      LinkRow("#${link.number.toInt()} ${link.title}", { PullRequestStateIcon(state, state.rawValue, size = 12.dp) }) {
        model.openPullRequest(link.repo, link.number.toInt())
      }
    }
  }
}

@Composable
private fun LinkRow(label: String, leading: @Composable () -> Unit, onClick: () -> Unit) {
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().argusClickable(interaction, label = label, onClick = onClick).padding(vertical = 2.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    leading()
    Text(label, Modifier.weight(1f), color = ArgusTheme.colors.text, style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis)
  }
}
