package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.PullRequestBucket
import dev.houwert.argus.core.pullrequests.PullRequestsStore
import dev.houwert.argus.core.pullrequests.inRepo
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.app.screens.git.PullRequestDetailView
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.RemotePullRequest
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.components.SectionLabel
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * The repository's pull requests that are yours to look at, grouped as the phone and Mac group them;
 * the one in the route opens beside the list with its checks, conversation, files and actions.
 */
@Composable
internal fun PullRequestsView(
  host: HostStore,
  repoRoot: String,
  focused: GitRoute.PullRequest?,
  go: (GitRoute) -> Unit,
  openExternal: (String) -> Unit,
  /** The session's own pull request, which may not be among the ones the computer lists. */
  sessionPullRequest: Pair<String, Int>? = null,
) {
  val store = remember(host) { PullRequestsStore(host) }
  val all by store.pullRequests.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  LaunchedEffect(store) { store.refresh() }
  val prs = all.inRepo(repoRoot)
  val list = @Composable {
    when {
      !loaded -> Loading("Loading pull requests", Modifier.fillMaxSize())
      prs.isEmpty() -> QuietEmptyState(
        Icon.pullRequests, "No pull requests", Modifier.fillMaxSize(),
        message = error?.let(PullRequestLabels::explain) ?: "Nothing open in this repository is yours to review or land.",
      )
      else -> PullRequestList(prs, focused?.number, go)
    }
  }
  if (focused == null) {
    list()
    return
  }
  val repo = prs.firstOrNull { it.number.toInt() == focused.number }?.repo
    ?: sessionPullRequest?.takeIf { it.second == focused.number }?.first
    ?: prs.firstOrNull()?.repo
  SplitPanes(leftWidth = 340.dp, left = list) {
    if (repo == null) QuietEmptyState(Icon.pullRequest, "Pull request #${focused.number} isn't listed", Modifier.fillMaxSize())
    else PullRequestDetail(store, host, repo, focused.number)
  }
}

@Composable
private fun PullRequestList(prs: List<RemotePullRequest>, selected: Int?, go: (GitRoute) -> Unit) {
  val groups = PullRequestBucket.group(prs)
  LazyColumn(Modifier.fillMaxSize().padding(vertical = 6.dp)) {
    for (group in groups) {
      item(key = group.bucket.name) { SectionLabel(group.bucket.title, Modifier.padding(start = 14.dp, top = 10.dp, bottom = 4.dp), count = group.prs.size) }
      items(group.prs, key = { it.repo + it.number }) { pr ->
        PullRequestRow(pr, pr.number.toInt() == selected) { go(GitRoute.PullRequest(pr.number.toInt())) }
      }
    }
  }
}

@Composable
private fun PullRequestRow(pr: RemotePullRequest, selected: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Column(
    Modifier.fillMaxWidth().padding(horizontal = 6.dp)
      .argusClickable(interaction, label = pr.title, ripple = false, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent)
      .padding(horizontal = 8.dp, vertical = 6.dp),
    verticalArrangement = Arrangement.spacedBy(2.dp),
  ) {
    Text(pr.title, color = theme.text, style = argusFont(13, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
    Text(
      "#${pr.number.toInt()} · ${pr.headRef} → ${pr.baseRef}" + (pr.author?.let { " · $it" } ?: "") + if (pr.isDraft) " · draft" else "",
      color = theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
  }
}

/** The redesigned detail shared with Android: two columns from 900dp, the sidebar as chips below. */
@Composable
internal fun PullRequestDetail(store: PullRequestsStore, host: HostStore, repo: String, number: Int) {
  PullRequestDetailView(store, host, repo, number)
}
