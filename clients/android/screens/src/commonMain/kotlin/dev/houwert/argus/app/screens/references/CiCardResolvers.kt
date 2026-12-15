package dev.houwert.argus.app.screens.references

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.core.ci.CiCardStore
import dev.houwert.argus.core.ci.CiCards
import dev.houwert.argus.core.ci.CiTarget
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.core.routing.EntityReference
import dev.houwert.argus.core.routing.WatchedCi
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.CiCardSource
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.CiCardActions
import dev.houwert.argus.ui.transcript.CiCheckRowsView
import dev.houwert.argus.ui.transcript.CiRunCardView
import dev.houwert.argus.ui.transcript.LocalCiCardSource
import dev.houwert.argus.ui.transcript.LocalOpenEntityLink
import dev.houwert.argus.ui.transcript.LocalReferenceCardOpened
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.ReferenceCardState
import dev.houwert.argus.ui.transcript.ReferenceCards
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/** The session of the transcript these cards sit in; null outside one. */
@Composable
internal fun transcriptSessionId(): String? {
  val env = LocalTranscript.current ?: return null
  val statuses by env.host.statusByAgent.collectAsState()
  return statuses[env.agentKey]?.sessionId
}

/** Reads while the card is composed, the app in front and connected, and the run going (or never read). */
@Composable
private fun PollCard(app: AppStore, needsRead: Boolean, read: suspend () -> Unit) {
  val connection by app.host.connection.collectAsState()
  LiveRefresh(enabled = needsRead && connection == Transport.State.Ready, interval = CiCards.REFRESH_SECONDS.seconds, action = read)
}

/** Goes to a run's Actions route, or its page on GitHub. */
@Composable
internal fun rememberCiOpen(): (CiTarget?) -> Unit {
  val openLink = LocalOpenEntityLink.current
  val uri = LocalUriHandler.current
  return remember(openLink, uri) {
    { target ->
      when (target) {
        is CiTarget.Route -> openLink?.invoke(EntityLink(target.path, EntityLink.Kind.CiRun))
        is CiTarget.Web -> runCatching { uri.openUri(target.url) }
        null -> Unit
      }
    }
  }
}

/** An Actions run's live card: read every 10 s while it goes, once when it's done. */
@Composable
internal fun ciRun(app: AppStore, ref: EntityReference.CiRun, label: String): ReferenceCardState {
  val store = app.ciCards
  val entry = store.runs.collectAsState().value[ref.runId]
  val denied = CiCardStore.runKey(ref.runId) in store.denied.collectAsState().value
  val sessionId = ref.sessionId ?: transcriptSessionId()
  val source = LocalCiCardSource.current
  PollCard(app, CiCards.needsRead(entry, denied) { with(CiCards) { it.isActive } }) {
    if (store.runNeedsRead(ref.runId)) store.readRun(ref.repo, ref.runId, sessionId, source)
  }
  if (denied) return ReferenceCardState.None
  val found = entry ?: return ReferenceCardState.Loading
  val opened = LocalReferenceCardOpened.current
  val go = rememberCiOpen()
  val card = found.card
  val repo = card.repo ?: ref.repo
  val actions = CiCardActions(
    open = {
      opened(EntityLink.Kind.CiRun)
      go(CiCards.target(card.sessionId, repo, ref.runId))
    },
    openRow = { row ->
      opened(EntityLink.Kind.CiRun)
      go(CiCards.target(row, card.sessionId, repo))
    },
    openOnGitHub = repo?.let { r -> { go(CiCards.target(null, r, ref.runId)) } },
  )
  return ReferenceCardState.Loaded(framed = false) { CiRunCardView(found, label, actions) }
}

/**
 * A pull request card's live checks while the pull request says they're [pending] or [failing]:
 * read like a run's jobs; null when there is nothing to draw.
 */
@Composable
internal fun rememberPullRequestChecks(app: AppStore, repo: String, number: Int, pending: Boolean, failing: Boolean): (@Composable () -> Unit)? {
  val store = app.ciCards
  val key = CiCardStore.checksKey(repo, number, null)
  val entry = store.checks.collectAsState().value[key]
  val denied = key in store.denied.collectAsState().value
  val sessionId = transcriptSessionId()
  val source = LocalCiCardSource.current
  // Pending by the pull request's own (slower) refresh keeps reading even after a settled read.
  val needs = !denied && (pending || failing) && (pending || CiCards.needsRead(entry) { with(CiCards) { it.isActive } })
  PollCard(app, needs) { store.readChecks(key, repo, number, sessionId, source) }
  if (!(pending || failing) || entry == null) return null
  val go = rememberCiOpen()
  val card = entry.card
  return { CiCheckRowsView(entry) { row -> go(CiCards.target(row, card.sessionId, card.repo ?: repo)) } }
}

/**
 * Under a shell call that watches CI: the run's card, or the pull request's card with its live
 * checks. A `gh pr checks --watch` naming no pull request asks the host for the session branch's.
 */
@Composable
fun rememberCiWatchCard(app: AppStore): @Composable (WatchedCi, String?) -> Unit = remember(app) {
  { watched, sessionId ->
    CompositionLocalProvider(LocalCiCardSource provides CiCardSource.toolCall) {
      when (watched) {
        is WatchedCi.Run -> ReferenceCards(listOf(runReference(watched, sessionId) to "Run ${watched.runId}"))
        is WatchedCi.Checks -> WatchedChecks(app, watched, sessionId)
      }
    }
  }
}

private fun runReference(watched: WatchedCi.Run, sessionId: String?): EntityReference.CiRun {
  val path = watched.repo?.let { "/actions/$it/runs/${watched.runId}" }
    ?: sessionId?.let { "/sessions/$it/git/actions?run=${watched.runId}" }
    ?: "/actions/runs/${watched.runId}"
  return EntityReference.CiRun(path, watched.repo, sessionId, watched.runId)
}

@Composable
private fun WatchedChecks(app: AppStore, watched: WatchedCi.Checks, sessionId: String?) {
  val repo = watched.repo
  val number = watched.number
  if (repo != null && number != null) return PullRequestCard(repo, number)
  val store = app.ciCards
  val key = CiCardStore.checksKey(repo, number, sessionId)
  val entry = store.checks.collectAsState().value[key]
  if (key in store.denied.collectAsState().value) return
  val connection by app.host.connection.collectAsState()
  // Until it answers, to learn which pull request; its own card reads the checks from then on.
  LaunchedEffect(key, connection == Transport.State.Ready, entry == null) {
    if (entry == null && connection == Transport.State.Ready) store.readChecks(key, repo, number, sessionId, CiCardSource.toolCall)
  }
  val card = entry?.card
  val foundRepo = card?.repo
  val foundNumber = card?.number?.toInt()
  when {
    foundRepo != null && foundNumber != null -> PullRequestCard(foundRepo, foundNumber)
    entry == null -> Box(
      Modifier.fillMaxWidth().height(84.dp)
        .background(ArgusTheme.colors.bgTertiary.copy(alpha = 0.5f), RoundedCornerShape(ArgusMetrics.radius)),
    )
    else -> Unit
  }
}

@Composable
private fun PullRequestCard(repo: String, number: Int) {
  ReferenceCards(listOf(EntityReference.PullRequest("/pull-requests/$repo/$number", repo, number) to "#$number"))
}

/**
 * Opens a tapped Actions run pill: the session route as it is; a run named by repository goes
 * where the host says it lives (the transcript's session, the project's, or GitHub).
 */
fun openCiRun(app: AppStore, ref: EntityReference.CiRun, openPath: (String) -> Unit, openUrl: (String) -> Unit) {
  if (ref.repo == null) return openPath(ref.path)
  val go = { card: CiRunCard? ->
    when (val target = CiCards.target(card?.sessionId, card?.repo ?: ref.repo, ref.runId)) {
      is CiTarget.Route -> openPath(target.path)
      is CiTarget.Web -> openUrl(target.url)
      null -> Unit
    }
  }
  app.ciCards.runs.value[ref.runId]?.let { return go(it.card) }
  app.scope.launch {
    app.ciCards.readRun(ref.repo, ref.runId, null, CiCardSource.message)
    go(app.ciCards.runs.value[ref.runId]?.card)
  }
}

/** [open] for every pill and card, but an Actions run named by repository resolves through [openCiRun] first. */
@Composable
fun rememberEntityLinkOpener(app: AppStore, open: (EntityLink) -> Unit): (EntityLink) -> Unit {
  val latest by rememberUpdatedState(open)
  val uri = LocalUriHandler.current
  return remember(app, uri) {
    { link ->
      val run = link.reference as? EntityReference.CiRun
      if (run?.repo != null) {
        openCiRun(app, run, { path -> latest(EntityLink(path, EntityLink.Kind.CiRun)) }, { url -> runCatching { uri.openUri(url) } })
      } else {
        latest(link)
      }
    }
  }
}
