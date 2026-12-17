package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.ci.CiCardStore
import dev.houwert.argus.core.ci.CiCards
import dev.houwert.argus.core.ci.CiTarget
import dev.houwert.argus.core.ci.PullRequestChecks
import dev.houwert.argus.core.pullrequests.CheckTone
import dev.houwert.argus.core.pullrequests.tone
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.PullRequestRouteTab
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiCardSource
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PullRequestCheckList
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlin.time.Duration.Companion.seconds

enum class PullRequestChecksAction(val wire: String) { Unfold("unfold"), Fold("fold"), OpenRun("open_run"), OpenDetails("open_details") }

enum class PullRequestChecksSurface(val wire: String) { MergeBox("merge_box"), ChecksTab("checks_tab") }

/** Reports the checks unfolding or a check opening; the app and the desktop each send their own event. */
val LocalPullRequestChecksUsed = staticCompositionLocalOf<((PullRequestChecksAction, PullRequestChecksSurface) -> Unit)?> { null }

/**
 * What outlives a route change: picking a check on the desktop navigates the window, which builds
 * the screen anew, so the unfolded cell, the folded groups and the list's scroll live per pull request.
 */
class PullRequestChecksMemory {
  var unfolded by mutableStateOf(false)
  val folds = mutableStateMapOf<PullRequestChecks.GroupKind, Boolean>()
  val scroll = ScrollState(0)

  companion object {
    private val byKey = HashMap<String, PullRequestChecksMemory>()

    fun of(repo: String, number: Int): PullRequestChecksMemory = byKey.getOrPut("${repo.lowercase()}#$number") { PullRequestChecksMemory() }
  }
}

/** The checks to list, required names, and where a run opens once the live read says. */
internal class LiveChecks(val rows: List<CiCardRow>, val required: Set<String>, val read: Boolean, val sessionId: String?)

/**
 * The head commit's checks: the host's live, ETag-cached `actions.checks_card`, every 10 s while
 * on screen and still going, the pull request's own checks until it lands.
 */
@Composable
internal fun rememberLiveChecks(repo: String, number: Int, detail: RemotePullRequestDetail): LiveChecks {
  val app = LocalAppStore.current
  val store = app.ciCards
  val key = CiCardStore.checksKey(repo, number, null)
  val entry = store.checks.collectAsState().value[key]
  val denied = key in store.denied.collectAsState().value
  val connection by app.host.connection.collectAsState()
  // Pending by the pull request's own (slower) refresh keeps reading even after a settled read.
  val pending = detail.checks.any { it.tone == CheckTone.Warning }
  val needs = !denied && (pending || CiCards.needsRead(entry) { with(CiCards) { it.isActive } })
  LiveRefresh(needs && connection == Transport.State.Ready, CiCards.REFRESH_SECONDS.seconds) {
    store.readChecks(key, repo, number, null, CiCardSource.pullRequest)
  }
  val card = entry?.card
  return remember(card, detail.checks) {
    LiveChecks(PullRequestChecks.rows(card, detail.checks), PullRequestChecks.requiredNames(detail.checks), card != null, card?.sessionId)
  }
}

/** Opens a check: an Actions job's run inside the pull request (on GitHub when no project has the repo), anything else in the browser. */
@Composable
internal fun rememberCheckOpener(repo: String, number: Int, live: LiveChecks, surface: PullRequestChecksSurface): (CiCardRow) -> Unit {
  val router = LocalRouter.current
  val uri = LocalUriHandler.current
  val used = LocalPullRequestChecksUsed.current
  return { row ->
    when (val target = PullRequestChecks.target(row)) {
      is PullRequestChecks.Target.Web -> {
        used?.invoke(PullRequestChecksAction.OpenDetails, surface)
        runCatching { uri.openUri(target.url) }
      }
      is PullRequestChecks.Target.Run -> {
        // No project has the repo: a run Argus can't show opens on GitHub, as a details page.
        if (live.read && live.sessionId == null) {
          used?.invoke(PullRequestChecksAction.OpenDetails, surface)
          (CiCards.target(null, repo, target.runId, target.jobId) as? CiTarget.Web)?.let { runCatching { uri.openUri(it.url) } }
        } else {
          used?.invoke(PullRequestChecksAction.OpenRun, surface)
          router.push(checkRunRoute(repo, number, target.runId, target.jobId))
        }
      }
      null -> Unit
    }
  }
}

internal fun checkRunRoute(repo: String, number: Int, run: Long, job: Long?) =
  Route.PullRequest(repo, number, "#$number", tab = PullRequestRouteTab.Checks.rawValue, run = run, job = job)

/** The merge box's unfolded Checks cell: about eight rows, scrolling inside. */
@Composable
internal fun MergeBoxChecks(model: PullRequestDetailModel, detail: RemotePullRequestDetail) {
  val memory = remember(model.repo, model.number) { PullRequestChecksMemory.of(model.repo, model.number) }
  val live = rememberLiveChecks(model.repo, model.number, detail)
  val open = rememberCheckOpener(model.repo, model.number, live, PullRequestChecksSurface.MergeBox)
  PullRequestCheckList(
    live.rows, live.required,
    Modifier.heightIn(max = MERGE_BOX_LIST_HEIGHT).verticalScroll(androidx.compose.foundation.rememberScrollState()),
    open = memory.folds, onOpen = open,
  )
}

/** About eight check rows. */
private val MERGE_BOX_LIST_HEIGHT = 380.dp

/** Folds or unfolds the merge box's Checks cell. */
@Composable
internal fun rememberMergeBoxChecksToggle(model: PullRequestDetailModel): Pair<Boolean, () -> Unit> {
  val memory = remember(model.repo, model.number) { PullRequestChecksMemory.of(model.repo, model.number) }
  val used = LocalPullRequestChecksUsed.current
  return memory.unfolded to {
    memory.unfolded = !memory.unfolded
    used?.invoke(if (memory.unfolded) PullRequestChecksAction.Unfold else PullRequestChecksAction.Fold, PullRequestChecksSurface.MergeBox)
  }
}

/**
 * The Checks tab: on a phone the grouped list, a check's run its own screen; on the desktop the list
 * on the leading side and the picked check's run on the trailing side, [run] coming from the route.
 */
@Composable
internal fun PullRequestChecksTab(
  model: PullRequestDetailModel,
  detail: RemotePullRequestDetail,
  run: ArgusRoute.PullRequestRun?,
  modifier: Modifier = Modifier,
) {
  val memory = remember(model.repo, model.number) { PullRequestChecksMemory.of(model.repo, model.number) }
  val live = rememberLiveChecks(model.repo, model.number, detail)
  val open = rememberCheckOpener(model.repo, model.number, live, PullRequestChecksSurface.ChecksTab)
  if (live.rows.isEmpty()) {
    MutedText("No checks ran on this pull request.")
    return
  }
  if (!LocalPullRequestDesktop.current) {
    Card { PullRequestCheckList(live.rows, live.required, open = memory.folds, onOpen = open) }
    return
  }
  val selected = run?.let { r -> live.rows.firstOrNull { it.runId?.toLong() == r.run && (r.job == null || it.jobId?.toLong() == r.job) }?.id }
  val theme = ArgusTheme.colors
  BoxWithConstraints(modifier.fillMaxWidth()) {
    // A narrow window gives the list at most 40%, so the run beside it stays readable.
    val listWidth = minOf(360.dp, maxWidth * 0.4f)
    Row(Modifier.fillMaxSize()) {
      Box(Modifier.width(listWidth).fillMaxHeight().verticalScroll(memory.scroll).padding(end = 8.dp)) {
        PullRequestCheckList(live.rows, live.required, selected = selected, open = memory.folds, onOpen = open)
      }
      Box(Modifier.width(1.dp).fillMaxHeight().background(theme.border))
      Box(Modifier.weight(1f).fillMaxHeight()) {
        if (run == null) EmptyState(Icons.actions, "Pick a check to see its run", Modifier.fillMaxSize())
        else PullRequestCheckRunPane(model.repo, model.number, run)
      }
    }
  }
}

/** Which session's Actions views open the run: the host names it on the checks card; null once read when no project has the repo. */
private sealed interface RunSession {
  data object Reading : RunSession
  data class Found(val id: String) : RunSession
  data object OnGitHub : RunSession
}

@Composable
private fun rememberRunSession(repo: String, number: Int): RunSession {
  val app = LocalAppStore.current
  val key = CiCardStore.checksKey(repo, number, null)
  val entry = app.ciCards.checks.collectAsState().value[key]
  val denied = key in app.ciCards.denied.collectAsState().value
  val connection by app.host.connection.collectAsState()
  // A deep link lands here before anything read the checks.
  LaunchedEffect(key, entry == null, connection == Transport.State.Ready) {
    if (entry == null && connection == Transport.State.Ready) app.ciCards.readChecks(key, repo, number, null, CiCardSource.pullRequest)
  }
  val session = entry?.card?.sessionId
  return when {
    session != null -> RunSession.Found(session)
    entry != null || denied -> RunSession.OnGitHub
    else -> RunSession.Reading
  }
}

/** The desktop's trailing side: the session Actions tab's run view, or with a job that job's log. */
@Composable
private fun PullRequestCheckRunPane(repo: String, number: Int, run: ArgusRoute.PullRequestRun) {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  val uri = LocalUriHandler.current
  val openExternal: (String) -> Unit = { runCatching { uri.openUri(it) } }
  when (val session = rememberRunSession(repo, number)) {
    RunSession.Reading -> Loading("Finding the run", Modifier.fillMaxSize())
    RunSession.OnGitHub -> RunOnGitHub(repo, run, openExternal)
    is RunSession.Found -> {
      val store = rememberActionsStore(app.host, session.id)
      val job = run.job
      if (job == null) {
        ActionRunDetail(
          app.host, store, run.run, hasControl(),
          openJob = { router.push(checkRunRoute(repo, number, run.run, it.id.toLong())) },
          openExternal = openExternal,
          openWorkflowFile = { path, ref -> router.push(Route.ActionWorkflowFile(session.id, path, ref)) },
        )
      } else {
        Column(Modifier.fillMaxSize()) {
          Btn("Back to the run", Modifier.padding(start = 8.dp, top = 8.dp), tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icons.chevronLeft) {
            router.push(checkRunRoute(repo, number, run.run, null))
          }
          ActionJobLog(app.host, store, run.run, job, openExternal, Modifier.weight(1f))
        }
      }
    }
  }
}

/** A phone's screen for a check's run (`?tab=checks&run=&job=`), on that check's job; back returns to the pull request. */
@Composable
internal fun PullRequestCheckRunScreen(repo: String, number: Int, run: ArgusRoute.PullRequestRun, artifactSaver: ArtifactSaver?) {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  val uri = LocalUriHandler.current
  val openExternal: (String) -> Unit = { runCatching { uri.openUri(it) } }
  val session = rememberRunSession(repo, number)
  val store = (session as? RunSession.Found)?.let { rememberActionsStore(app.host, it.id) }
  val loaded = store?.runById?.collectAsState()?.value?.get(run.run)
  GitScaffold(loaded?.let { "${it.workflowName} #${it.number.toInt()}" } ?: "Run") {
    when (session) {
      RunSession.Reading -> Loading("Finding the run", Modifier.fillMaxSize())
      RunSession.OnGitHub -> RunOnGitHub(repo, run, openExternal)
      is RunSession.Found -> ActionRunDetail(
        app.host, store ?: return@GitScaffold, run.run, hasControl(),
        openJob = { job -> router.push(Route.ActionJob(session.id, run.run, job.id.toLong(), job.name)) },
        openExternal = openExternal,
        openWorkflowFile = { path, ref -> router.push(Route.ActionWorkflowFile(session.id, path, ref)) },
        selectedJob = run.job,
        artifactSaver = artifactSaver,
      )
    }
  }
}

@Composable
private fun RunOnGitHub(repo: String, run: ArgusRoute.PullRequestRun, openExternal: (String) -> Unit) {
  val url = (CiCards.target(null, repo, run.run, run.job) as? CiTarget.Web)?.url
  EmptyState(
    Icons.actions, "This run opens on GitHub", Modifier.fillMaxSize(),
    body = "No project on this computer has this repository, so Argus can't show its run.",
  ) {
    if (url != null) Btn("Open on GitHub", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icons.openExternal) { openExternal(url) }
  }
}
