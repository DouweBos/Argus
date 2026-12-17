package dev.houwert.argus.app.screens.git

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.PullRequestRouteTab
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.pullrequests.PullRequestBucket
import dev.houwert.argus.core.stores.StoreEvent
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RemotePullRequest
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.BodyText
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.LoadPhaseBox
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.Screen
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/** Every pull request the computer thinks is yours to look at, bucketed as the Mac does: what needs you first. */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun PullRequestsScreen() {
  val app = LocalAppStore.current
  val store = app.pullRequests
  val router = LocalRouter.current
  val scope = rememberCoroutineScope()
  val connection by app.host.connection.collectAsState()
  val prs by store.pullRequests.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  var refreshing by remember { mutableStateOf(false) }
  LaunchedEffect(Unit) { store.refresh() }
  LiveRefresh(connection == Transport.State.Ready, 30.seconds) { store.refresh() }
  val groups = PullRequestBucket.group(prs)

  GitScaffold("Pull Requests") {
    PullToRefreshBox(refreshing, onRefresh = {
      refreshing = true
      scope.launch {
        store.refresh()
        refreshing = false
      }
    }, Modifier.fillMaxSize()) {
      LoadPhaseBox(
        loaded, error?.let(PullRequestLabels::explain), prs.isEmpty(), Modifier.fillMaxSize(),
        loadingLabel = "Loading pull requests", failedTitle = "Couldn't fetch pull requests",
        onRetry = { scope.launch { store.refresh() } },
        empty = { EmptyState(Icons.pullRequests, "No pull requests", body = "Nothing open that's yours to review or land.") },
      ) {
        Screen {
          error?.let { Banner(PullRequestLabels.explain(it), tone = Tone.Danger) }
          if (groups.none { it.bucket.needsAttention }) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
              Icon(Icons.check, null, Modifier.size(14.dp), tint = ArgusTheme.colors.textMuted)
              MutedText("Nothing waiting on you right now.")
            }
          }
          for (group in groups) {
            ListSection(header = "${group.bucket.title} · ${group.prs.size}") {
              for (pr in group.prs) {
                PullRequestRow(pr) { router.push(Route.PullRequest(pr.repo, pr.number.toInt(), pr.title)) }
              }
            }
          }
        }
      }
    }
  }
}

/** One PR in the list: what it is, its review state, who and where, and why you're seeing it. */
@Composable
private fun PullRequestRow(pr: RemotePullRequest, onOpen: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val author = pr.author?.let { "by $it" } ?: "unknown author"
  Row(
    Modifier.fillMaxWidth().argusClickable(interaction, label = "Open ${pr.title}", onClick = onOpen).padding(horizontal = 16.dp, vertical = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    Icon(Icons.pullRequest, null, Modifier.padding(top = 2.dp).size(16.dp), tint = if (pr.isDraft) theme.textMuted else theme.success)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        BodyText(pr.title, Modifier.weight(1f), maxLines = 2)
        if (pr.isDraft) Badge("Draft", tone = Tone.PrDraft)
        pr.reviewDecision?.let(PullRequestLabels::review)?.let { (label, tone) -> Badge(label, tone = tone) }
      }
      MutedText("${pr.repo} ${PullRequestLabels.ref(pr.number.toInt(), pr.url)} · $author · updated ${PullRequestLabels.relative(pr.updatedAt)}", maxLines = 2)
      dev.houwert.argus.ui.components.FlowRow(spacing = 4.dp, rowSpacing = 4.dp, packed = true) {
        for (reason in pr.reasons) Badge(PullRequestLabels.reason(reason), tone = PullRequestLabels.reasonTone(reason))
        Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.branch, null, Modifier.size(11.dp), tint = theme.textSecondary)
          Text(pr.headRef, color = theme.textSecondary, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
        }
      }
    }
  }
}

/** One pull request; the title shows in its header, so the bar carries only `repo #number`. */
@Composable
fun PullRequestScreen(
  repo: String,
  number: Int,
  label: String,
  guide: Boolean = false,
  tab: String? = null,
  run: Long? = null,
  job: Long? = null,
  artifactSaver: ArtifactSaver? = null,
) {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  // The desktop's window route owns the Guide tab, so back and deep links reach it; the phone's tabs are its own.
  val routed = LocalPullRequestDesktop.current
  val checkRun = ArgusRoute.PullRequest(repo, number, PullRequestRouteTab.fromRaw(tab), run, job).pullRequestRun
  // A phone pushes a check's run as its own screen; the desktop shows it beside the Checks tab's list.
  if (!routed && checkRun != null) return PullRequestCheckRunScreen(repo, number, checkRun, artifactSaver)
  val key = "$repo#$number"
  val url = app.pullRequests.detailById.collectAsState().value[key]?.url
  val uri = LocalUriHandler.current
  val browse = url?.let {
    BarAction(PullRequestLabels.openOn(it), Icons.openExternal) {
      app.host.hooks.track(StoreEvent.PullRequestActed(StoreEvent.PullRequestAction.Browse))
      runCatching { uri.openUri(it) }
    }
  }
  GitScaffold(PullRequestLabels.windowTitle(repo, number, url), actions = listOfNotNull(browse)) {
    val initial = remember(key, guide, tab) {
      if (guide) PullRequestTab.Guide else PullRequestTab.ofRoute(PullRequestRouteTab.fromRaw(tab)) ?: PullRequestTabHandoff.take(key) ?: PullRequestTab.Overview
    }
    val model = rememberPullRequestDetailModel(app.pullRequests, app.host, repo, number, initial)
    PullRequestDetailView(
      app.pullRequests, app.host, repo, number, model = model, routeGuide = guide.takeIf { routed },
      onRouteGuide = { toGuide, picked ->
        if (!toGuide) PullRequestTabHandoff.put(key, picked)
        router.push(Route.PullRequest(repo, number, label, guide = toGuide))
      },
      checkRun = checkRun,
    )
  }
}
