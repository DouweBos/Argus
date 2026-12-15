package dev.houwert.argus.app.screens.references

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.screens.inbox.DecidableProposalCard
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.core.automations.isActive
import dev.houwert.argus.core.pullrequests.CheckTone
import dev.houwert.argus.core.pullrequests.id
import dev.houwert.argus.core.pullrequests.tone
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.EntityReference
import dev.houwert.argus.core.routing.PullRequestRouteTab
import dev.houwert.argus.core.stores.adoptSession
import dev.houwert.argus.core.stores.integrations
import dev.houwert.argus.core.stores.linearConnected
import dev.houwert.argus.core.stores.linearIssue
import dev.houwert.argus.core.stores.loadAgentStatus
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.LinearIssueDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemotePullRequest
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.sessions.SessionRow
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.transcript.AgentReferenceBody
import dev.houwert.argus.ui.transcript.IssueReferenceBody
import dev.houwert.argus.ui.transcript.PullRequestReference
import dev.houwert.argus.ui.transcript.PullRequestReferenceBody
import dev.houwert.argus.ui.transcript.ReferenceCardResolver
import dev.houwert.argus.ui.transcript.ReferenceCardState
import dev.houwert.argus.ui.transcript.RunReferenceCard
import kotlin.time.Duration.Companion.seconds

/**
 * Reference cards from what the app's stores hold: each looks its entity up by id once when it
 * isn't held yet, then follows the store, so a status change redraws it in place. Shared by the
 * phone and Windows/Linux.
 */
@Composable
fun rememberReferenceCardResolver(app: AppStore): ReferenceCardResolver {
  val issues = remember(app) { mutableStateMapOf<String, LinearIssueDetail?>() }
  return remember(app) {
    ReferenceCardResolver { ref, label ->
      when (ref) {
        is EntityReference.Agent -> agent(app, ref)
        is EntityReference.Session -> session(app, ref)
        is EntityReference.Proposal -> proposal(app, ref)
        is EntityReference.PullRequest -> pullRequest(app, ref)
        is EntityReference.Issue -> issue(app, ref, issues)
        is EntityReference.Run -> run(app, ref)
        is EntityReference.CiRun -> ciRun(app, ref, label)
      }
    }
  }
}

/** Whether the by-id lookup has answered; it waits for a connection, so offline reads as loading, not gone. */
@Composable
private fun rememberLooked(app: AppStore, key: Any, load: suspend () -> Unit): Boolean {
  val connection by app.host.connection.collectAsState()
  var looked by remember(key) { mutableStateOf(false) }
  LaunchedEffect(key, connection == Transport.State.Ready) {
    if (connection != Transport.State.Ready || looked) return@LaunchedEffect
    load()
    looked = true
  }
  return looked
}

private fun <T> settle(found: T?, looked: Boolean, card: (T) -> ReferenceCardState): ReferenceCardState = when {
  found != null -> card(found)
  looked -> ReferenceCardState.Gone
  else -> ReferenceCardState.Loading
}

@Composable
private fun agent(app: AppStore, ref: EntityReference.Agent): ReferenceCardState {
  val host = app.host
  val statuses by host.statusByAgent.collectAsState()
  val byRepo by host.agentsByRepo.collectAsState()
  val recent by host.recentAgents.collectAsState()
  val gone by host.goneAgents.collectAsState()
  val agent = statuses[ref.agentId]
    ?: byRepo.values.firstNotNullOfOrNull { list -> list.firstOrNull { it.agentId == ref.agentId } }
    ?: recent.firstOrNull { it.agentId == ref.agentId }
  val looked = rememberLooked(app, ref.key) { if (agent == null) host.loadAgentStatus(ref.agentId) }
  LiveRefresh(enabled = looked && agent?.status == RemoteAgentStatusStatus.running, interval = 15.seconds) { host.loadAgentStatus(ref.agentId) }
  if (ref.agentId in gone && agent == null) return ReferenceCardState.Gone
  return settle(agent, looked) { found -> ReferenceCardState.Loaded { AgentReferenceBody(found) } }
}

@Composable
private fun session(app: AppStore, ref: EntityReference.Session): ReferenceCardState {
  val host = app.host
  host.sessionsByRepo.collectAsState().value
  host.scratchPads.collectAsState().value
  host.adoptedSessions.collectAsState().value
  val byRepo by host.agentsByRepo.collectAsState()
  val git by host.gitStatusBySession.collectAsState()
  val session = host.session(ref.sessionId)
  val looked = rememberLooked(app, ref.key) { if (session == null) host.adoptSession(ref.sessionId) }
  return settle(session, looked) { found ->
    val agents = byRepo[found.repoRoot].orEmpty().filter { it.sessionId == found.id }
    ReferenceCardState.Loaded { SessionRow(found, agents, git = git[found.id], detailed = true) }
  }
}

@Composable
private fun proposal(app: AppStore, ref: EntityReference.Proposal): ReferenceCardState {
  val proposals = app.proposals
  proposals.detailById.collectAsState().value
  proposals.proposals.collectAsState().value
  proposals.recent.collectAsState().value
  val looked = rememberLooked(app, ref.key) { proposals.load(ref.proposalId) }
  return settle(proposals.cached(ref.proposalId), looked) { found ->
    ReferenceCardState.Loaded(framed = false) { open -> DecidableProposalCard(found, inRun = true, onOpen = open) }
  }
}

@Composable
private fun pullRequest(app: AppStore, ref: EntityReference.PullRequest): ReferenceCardState {
  val store = app.pullRequests
  val details by store.detailById.collectAsState()
  val listed by store.pullRequests.collectAsState()
  val detail = details[ref.repo + "#" + ref.number] ?: details.values.firstOrNull { it.matches(ref) }
  val summary = listed.firstOrNull { it.repo.equals(ref.repo, ignoreCase = true) && it.number.toInt() == ref.number }
  val looked = rememberLooked(app, ref.key) { store.loadDetail(ref.repo, ref.number) }
  LiveRefresh(enabled = looked && detail != null && detail.state.lowercase() == "open", interval = 30.seconds) {
    store.loadDetail(ref.repo, ref.number)
  }
  val card = detail?.let { reference(it, summary) } ?: summary?.let { reference(it) }
  val tones = detail?.takeIf { it.state.lowercase() == "open" }?.checks.orEmpty().map { it.tone }
  val checks = rememberPullRequestChecks(app, ref.repo, ref.number, pending = CheckTone.Warning in tones, failing = CheckTone.Danger in tones)
  // Its check rows showing, the card opens the pull request on its Checks tab.
  val openPath = checks?.let { ArgusRoute.PullRequest(ref.repo, ref.number, PullRequestRouteTab.Checks).path }
  return settle(card, looked) { found -> ReferenceCardState.Loaded(openPath = openPath) { PullRequestReferenceBody(found, checks) } }
}

private fun RemotePullRequestDetail.matches(ref: EntityReference.PullRequest) =
  repo.equals(ref.repo, ignoreCase = true) && number.toInt() == ref.number

private fun reference(pr: RemotePullRequestDetail, summary: RemotePullRequest?): PullRequestReference {
  val state = when {
    pr.merged -> SessionPullRequestState.merged
    pr.state.lowercase() == "closed" -> SessionPullRequestState.closed
    pr.isDraft -> SessionPullRequestState.draft
    else -> SessionPullRequestState.open
  }
  val tones = pr.checks.map { it.tone }
  val (checks, checksTone) = when {
    tones.isEmpty() -> null to Tone.Muted
    CheckTone.Danger in tones -> "${tones.count { it == CheckTone.Danger }} failing" to Tone.Danger
    CheckTone.Warning in tones -> "Checks running" to Tone.Warning
    else -> "Checks passed" to Tone.Success
  }
  return PullRequestReference(
    PullRequestLabels.ref(pr.number.toInt(), pr.url), pr.title, state, checks, checksTone,
    summary?.reviewDecision?.let(PullRequestLabels::review),
  )
}

private fun reference(pr: RemotePullRequest) = PullRequestReference(
  PullRequestLabels.ref(pr.number.toInt(), pr.url), pr.title,
  if (pr.isDraft) SessionPullRequestState.draft else SessionPullRequestState.open,
  review = pr.reviewDecision?.let(PullRequestLabels::review),
)

@Composable
private fun issue(app: AppStore, ref: EntityReference.Issue, cache: MutableMap<String, LinearIssueDetail?>): ReferenceCardState {
  val host = app.host
  host.integrations.collectAsState().value
  val looked = rememberLooked(app, ref.key) {
    if (cache.containsKey(ref.identifier) || !host.linearConnected) return@rememberLooked
    cache[ref.identifier] = runCatching { host.linearIssue(ref.identifier).first }.getOrNull()
  }
  return settle(cache[ref.identifier], looked) { issue ->
    ReferenceCardState.Loaded {
      IssueReferenceBody(
        issue.identifier, issue.title, issue.state.name, issue.state.type, issue.state.color, issue.assignee, issue.assigneeAvatarUrl,
      )
    }
  }
}

@Composable
private fun run(app: AppStore, ref: EntityReference.Run): ReferenceCardState {
  val store = app.automations
  val details by store.detailByRun.collectAsState()
  val runs by store.runs.collectAsState()
  val quick by store.quickRuns.collectAsState()
  val run = details[ref.runId]?.run ?: runs.firstOrNull { it.id == ref.runId } ?: quick?.firstOrNull { it.id == ref.runId }
  val looked = rememberLooked(app, ref.key) { store.loadRun(ref.runId) }
  LiveRefresh(enabled = looked && run?.isActive == true, interval = 10.seconds) { store.loadRun(ref.runId) }
  return settle(run, looked) { found -> ReferenceCardState.Loaded(framed = false) { open -> RunReferenceCard(found, open) } }
}
