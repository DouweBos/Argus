package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.automations.RunRow
import dev.houwert.argus.ui.components.AgentRow
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.PullRequestStateIcon
import dev.houwert.argus.ui.components.cardSurface
import dev.houwert.argus.ui.integrations.IssueStatusGlyph
import dev.houwert.argus.ui.integrations.LinearAvatar
import dev.houwert.argus.ui.sessions.statusTone
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/** An agent's card: status dot and name, then where it runs and when it last did something. */
@Composable
fun AgentReferenceBody(agent: RemoteAgentStatus) {
  val place = listOfNotNull(agent.sessionLabel, agent.projectName).firstOrNull { it.isNotEmpty() }
  val active = agent.lastActivityAt?.let { Labels.timeAgo(it) }
  AgentRow(
    Labels.agentName(agent), agent.statusTone,
    running = agent.status == RemoteAgentStatusStatus.running,
    attention = Labels.awaitingLabel(agent),
    meta = listOfNotNull(place, active).joinToString(" · ").ifEmpty { Labels.statusLabel(agent.status) },
  )
}

/** A run's card: the run history's row, its own padding standing in for the card's. */
@Composable
fun RunReferenceCard(run: RemoteAutomationRun, open: () -> Unit) {
  Box(Modifier.fillMaxWidth().cardSurface()) { RunRow(run, onClick = open, showName = true) }
}

/** What a pull request's card says about it. */
class PullRequestReference(
  val ref: String,
  val title: String,
  val state: SessionPullRequestState,
  /** "3 of 4 checks passed", null when it has none or they aren't known yet. */
  val checks: String? = null,
  val checksTone: Tone = Tone.Muted,
  val review: Pair<String, Tone>? = null,
)

/** [checks]: the live check rows while any is pending or failing (see [CiCheckRowsView]). */
@Composable
fun PullRequestReferenceBody(pr: PullRequestReference, checks: (@Composable () -> Unit)? = null) {
  val theme = ArgusTheme.colors
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      PullRequestStateIcon(pr.state, stateLabel(pr.state))
      Text(pr.ref, color = theme.textMuted, style = argusFont(13, mono = true))
      Text(pr.title, Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
    FlowRow(spacing = 4.dp, rowSpacing = 4.dp, packed = true) {
      Badge(stateLabel(pr.state), tone = stateTone(pr.state))
      pr.checks?.let { Badge(it, tone = pr.checksTone) }
      pr.review?.let { (label, tone) -> Badge(label, tone = tone) }
    }
    checks?.invoke()
  }
}

private fun stateLabel(state: SessionPullRequestState) = when (state) {
  SessionPullRequestState.draft -> "Draft"
  SessionPullRequestState.merged -> "Merged"
  SessionPullRequestState.closed -> "Closed"
  else -> "Open"
}

private fun stateTone(state: SessionPullRequestState) = when (state) {
  SessionPullRequestState.merged -> Tone.PrMerged
  SessionPullRequestState.closed -> Tone.PrClosed
  SessionPullRequestState.draft -> Tone.PrDraft
  else -> Tone.PrOpen
}

/** A Linear issue's card: identifier and assignee, then its status glyph, title and status name. */
@Composable
fun IssueReferenceBody(
  identifier: String,
  title: String,
  stateName: String,
  stateType: String,
  stateColor: String?,
  assignee: String?,
  assigneeAvatarUrl: String?,
) {
  val theme = ArgusTheme.colors
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(identifier, Modifier.weight(1f), color = theme.textMuted, style = argusFont(11, mono = true), maxLines = 1)
      assignee?.let { LinearAvatar(it, url = assigneeAvatarUrl, size = 18.dp) }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      IssueStatusGlyph(stateType, color = stateColor)
      Text(title, Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
    Text(listOfNotNull(stateName, assignee).joinToString(" · "), color = theme.textSecondary, style = argusFont(12), maxLines = 1)
  }
}
