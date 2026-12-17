package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.core.ci.CiCardStore
import dev.houwert.argus.core.pullrequests.PullRequestsStore
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.ViewedFiles
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.kit.util.DiffParser
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.ChangeCounts
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.Hairline
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PersonAvatar
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.PullRequestSizeBar
import dev.houwert.argus.ui.components.QuietTab
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/**
 * One pull request: header, tabs (Overview, Guide, Commits, Checks, Files) and, on Overview, the
 * merge box, description, comments and sidebar. Shared by Android and Argus for Windows/Linux.
 */
@Composable
fun PullRequestDetailView(
  store: PullRequestsStore,
  host: HostStore,
  repo: String,
  number: Int,
  modifier: Modifier = Modifier,
  model: PullRequestDetailModel = rememberPullRequestDetailModel(store, host, repo, number),
  routeGuide: Boolean? = null,
  onRouteGuide: (toGuide: Boolean, picked: PullRequestTab) -> Unit = { _, _ -> },
  /** The route's check run, open beside the Checks tab's list on the desktop. */
  checkRun: ArgusRoute.PullRequestRun? = null,
) {
  val theme = ArgusTheme.colors
  val connection by host.connection.collectAsState()
  val details by store.detailById.collectAsState()
  val error by store.error.collectAsState()
  val detail = details["$repo#$number"]
  var files by remember(repo, number) { mutableStateOf<List<DiffFile>?>(null) }
  var filesFailure by remember(repo, number) { mutableStateOf<String?>(null) }
  val viewed = remember(repo, number) { ViewedFiles(ViewedFiles.Scope.PullRequest(repo, number), host) }

  LaunchedEffect(repo, number) {
    launch { viewed.load() }
    launch {
      try {
        files = DiffParser.parse(store.diff(repo, number))
        filesFailure = null
      } catch (e: Exception) {
        if (!HostStore.isQuiet(e)) filesFailure = HostStore.describe(e)
      }
    }
    model.load()
  }
  LiveRefresh(connection == Transport.State.Ready, 30.seconds) {
    model.load()
    // A push since flips viewed files to changed; GitHub decides which.
    viewed.load()
  }

  val scroll = rememberScrollState()
  model.scroll = scroll
  BoxWithConstraints(modifier.fillMaxSize().background(theme.bg)) {
    val wide = LocalPullRequestDesktop.current && maxWidth >= 900.dp
    // The desktop's Checks tab splits the height between its list and the run, each scrolling on its own.
    val split = LocalPullRequestDesktop.current && detail != null && PullRequestTab.shown(model.tab, routeGuide) == PullRequestTab.Checks
    Column(
      Modifier.fillMaxSize().then(if (split) Modifier else Modifier.verticalScroll(scroll)).onGloballyPositioned(model::placeContent).padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      error?.let { Banner(PullRequestLabels.explain(it), tone = Tone.Danger) }
      if (detail == null) {
        Loading("Reading the pull request")
        return@Column
      }
      PullRequestHeader(detail)
      val shown = PullRequestTab.shown(model.tab, routeGuide)
      // The live read counts every check on the head commit; the pull request's own list only the latest per name.
      val liveChecks = LocalAppStore.current.ciCards.checks.collectAsState().value[CiCardStore.checksKey(repo, number, null)]?.card
        ?.takeIf { it.unavailable == null && it.rows.isNotEmpty() }?.rows?.size
      PullRequestTabs(shown, detail, files?.size, liveChecks) { tab ->
        model.tab = tab
        PullRequestTab.routeChange(tab, routeGuide)?.let { onRouteGuide(it, tab) }
      }
      when (shown) {
        PullRequestTab.Overview -> PullRequestOverview(model, detail, wide)
        PullRequestTab.Guide -> PullRequestGuideTab(repo, number, detail)
        PullRequestTab.Commits -> PullRequestCommitsTab(model, detail)
        PullRequestTab.Checks -> PullRequestChecksTab(model, detail, checkRun, if (split) Modifier.weight(1f) else Modifier)
        PullRequestTab.Files -> PullRequestFilesTab(files, filesFailure, viewed, hasControl())
      }
    }
  }
  PullRequestPromptDialog(model, detail)
}

/** State badge and title, then one meta line: author, `head → base`, when it opened, and its size. */
@Composable
private fun PullRequestHeader(detail: RemotePullRequestDetail) {
  val theme = ArgusTheme.colors
  val (label, tone) = when {
    detail.merged -> "Merged" to Tone.PrMerged
    detail.state.equals("CLOSED", ignoreCase = true) -> "Closed" to Tone.PrClosed
    detail.isDraft -> "Draft" to Tone.PrDraft
    else -> "Open" to Tone.PrOpen
  }
  Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      Badge(label, tone = tone)
      Text(detail.title, Modifier.weight(1f), color = theme.text, style = argusFont(18, FontWeight.SemiBold))
    }
    FlowRow(spacing = 8.dp, rowSpacing = 6.dp, packed = true) {
      Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        PersonAvatar(detail.author, detail.authorAvatarUrl, size = 18.dp)
        Text(detail.author ?: "Someone", color = theme.text, style = argusFont(12, FontWeight.Medium))
      }
      Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        BranchChip(detail.headRef)
        Icon(Icons.arrowRight, "into", Modifier.size(11.dp), tint = theme.textMuted)
        BranchChip(detail.baseRef)
      }
      detail.createdAt?.let { MutedText("opened ${PullRequestLabels.relative(it)}", maxLines = 1) }
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        ChangeCounts(detail.additions.toInt(), detail.deletions.toInt())
        PullRequestSizeBar(detail.additions.toInt(), detail.deletions.toInt())
      }
    }
  }
}

@Composable
internal fun BranchChip(name: String) {
  val theme = ArgusTheme.colors
  Text(
    name,
    Modifier.background(theme.bgTertiary, androidx.compose.foundation.shape.RoundedCornerShape(5.dp)).padding(horizontal = 6.dp, vertical = 2.dp)
      .widthIn(max = 220.dp),
    color = theme.textSecondary, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
  )
}

@Composable
private fun PullRequestTabs(shown: PullRequestTab, detail: RemotePullRequestDetail, fileCount: Int?, checkCount: Int?, pick: (PullRequestTab) -> Unit) {
  val tabs = PullRequestTab.entries.filter { it != PullRequestTab.Guide || detail.changedFiles > 0 }
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      for (tab in tabs) {
        val count = when (tab) {
          PullRequestTab.Commits -> detail.commits?.size
          PullRequestTab.Checks -> (checkCount ?: detail.checks.size).takeIf { it > 0 }
          PullRequestTab.Files -> fileCount ?: detail.changedFiles.toInt()
          else -> null
        }
        QuietTab(if (count != null) "${tab.label} $count" else tab.label, shown == tab) { pick(tab) }
      }
    }
    Hairline()
  }
}
