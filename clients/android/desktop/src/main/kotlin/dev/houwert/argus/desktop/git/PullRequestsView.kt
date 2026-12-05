package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.pullrequests.CheckTone
import dev.houwert.argus.core.pullrequests.PullRequestBucket
import dev.houwert.argus.core.pullrequests.PullRequestsStore
import dev.houwert.argus.core.pullrequests.RemoteMergeStrategy
import dev.houwert.argus.core.pullrequests.inRepo
import dev.houwert.argus.core.pullrequests.tone
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.RemotePullRequest
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.util.DiffParser
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FileDiffCard
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MenuAction
import dev.houwert.argus.ui.components.OverflowMenu
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.components.SectionLabel
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.MarkdownView
import kotlinx.coroutines.launch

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
    else PullRequestDetail(store, repo, focused.number, openExternal)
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

@Composable
internal fun PullRequestDetail(store: PullRequestsStore, repo: String, number: Int, openExternal: (String) -> Unit) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  var detail by remember(repo, number) { mutableStateOf<RemotePullRequestDetail?>(null) }
  var patch by remember(repo, number) { mutableStateOf<String?>(null) }
  var comment by remember(repo, number) { mutableStateOf("") }
  LaunchedEffect(repo, number) {
    detail = store.loadDetail(repo, number)
    patch = runCatching { store.diff(repo, number) }.getOrDefault("")
  }
  val current = detail ?: run {
    Loading("Loading #$number", Modifier.fillMaxSize())
    return
  }
  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      Text(current.title, Modifier.weight(1f), color = theme.text, style = argusFont(17, FontWeight.SemiBold))
      Btn("Open on the web", tone = ButtonTone.Ghost, small = true, hugs = true) { openExternal(current.url) }
      if (!current.merged && current.state.equals("open", ignoreCase = true)) {
        OverflowMenu(
          "Merge",
          RemoteMergeStrategy.entries.map { strategy ->
            MenuAction(strategy.label) { scope.launch { if (store.merge(repo, number, strategy)) detail = store.loadDetail(repo, number) } }
          },
          icon = Icon.merge,
        )
      }
    }
    Text(
      "#$number · ${current.headRef} → ${current.baseRef} · ${stateLabel(current)} · +${current.additions.toInt()} −${current.deletions.toInt()} in ${current.changedFiles.toInt()} files",
      color = theme.textMuted, style = argusFont(12),
    )
    if (current.body.isNotBlank()) MarkdownView(current.body, baseSize = 13)
    if (current.checks.isNotEmpty()) {
      SectionLabel("Checks", count = current.checks.size)
      for (check in current.checks) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          androidx.compose.foundation.layout.Box(Modifier.size(8.dp).background(checkColor(check.tone), CircleShape))
          Text(check.name, color = theme.textSecondary, style = argusFont(12))
        }
      }
    }
    if (current.comments.isNotEmpty()) {
      SectionLabel("Conversation", count = current.comments.size)
      for (c in current.comments) {
        Column(Modifier.fillMaxWidth().background(theme.bgSecondary).padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
          Text((c.author ?: "Someone") + (c.reviewState?.let { " · ${it.lowercase().replace('_', ' ')}" } ?: ""), color = theme.textMuted, style = argusFont(11))
          MarkdownView(c.body, baseSize = 13)
        }
      }
    }
    ThemedTextField(comment, { comment = it }, "Leave a comment", multiline = true, lines = 2..6)
    Btn("Comment", small = true, hugs = true, enabled = comment.isNotBlank()) {
      scope.launch {
        if (store.comment(repo, number, comment.trim())) {
          comment = ""
          detail = store.loadDetail(repo, number)
        }
      }
    }
    val files = remember(patch) { patch?.let(DiffParser::parse) }
    SectionLabel("Files changed", count = files?.size)
    when {
      files == null -> Loading("Loading changes")
      files.isEmpty() -> Text("No changes to show.", color = theme.textMuted, style = argusFont(12))
      else -> for (file in files) FileDiffCard(file)
    }
  }
}

private fun stateLabel(detail: RemotePullRequestDetail): String = when {
  detail.merged -> "merged"
  detail.isDraft -> "draft"
  else -> detail.state.lowercase()
}

@Composable
private fun checkColor(tone: CheckTone): Color {
  val theme = ArgusTheme.colors
  return when (tone) {
    CheckTone.Success -> theme.success
    CheckTone.Danger -> theme.error
    CheckTone.Warning -> theme.warning
    CheckTone.Muted -> theme.textMuted
  }
}
