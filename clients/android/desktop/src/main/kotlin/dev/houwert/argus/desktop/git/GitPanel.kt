package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.git.GitRefs
import dev.houwert.argus.core.git.refs
import dev.houwert.argus.core.pullrequests.pullRequestRepo
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.observeIpc
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.ui.components.PillTab
import dev.houwert.argus.ui.components.PillTabBar
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** The git panel's top-level views; the lit one is read from the route. */
internal enum class GitTab(val title: String) { Changes("Changes"), History("History"), PullRequests("Pull requests"), Actions("Actions"), Conflicts("Conflicts") }

internal val GitRoute.tab: GitTab
  get() = when (this) {
    GitRoute.Conflicts, is GitRoute.ConflictFile -> GitTab.Conflicts
    GitRoute.PullRequests, is GitRoute.PullRequest -> GitTab.PullRequests
    is GitRoute.Actions, is GitRoute.ActionsWorkflowFile -> GitTab.Actions
    GitRoute.History, is GitRoute.Commit, is GitRoute.Branches, is GitRoute.Tags -> GitTab.History
    else -> GitTab.Changes
  }

private val GitTab.route: GitRoute
  get() = when (this) {
    GitTab.Changes -> GitRoute.Working
    GitTab.History -> GitRoute.History
    GitTab.PullRequests -> GitRoute.PullRequests
    GitTab.Actions -> GitRoute.Actions()
    GitTab.Conflicts -> GitRoute.Conflicts
  }

/**
 * A session's git panel at `/sessions/:id/git/:view`: the refs sidebar, the views' pills and the
 * routed sub-view. Every pill, row and file only navigates; what's lit is read from [view].
 */
@Composable
fun GitPanel(
  host: HostStore,
  sessionId: String,
  view: GitRoute,
  navigate: (ArgusRoute) -> Unit,
  modifier: Modifier = Modifier,
  openExternal: (String) -> Unit = {},
) {
  val theme = ArgusTheme.colors
  val workspace = rememberGitWorkspace(host, sessionId)
  val go: (GitRoute) -> Unit = { navigate(ArgusRoute.SessionGit(sessionId, it)) }
  val copy by workspace.copy.collectAsState()
  val status by workspace.status.collectAsState()
  val tabs = listOfNotNull(
    PillTab(GitTab.Changes, "Changes", Icon.changes, badge = (copy.staged.size + copy.unstaged.size).takeIf { it > 0 }),
    PillTab(GitTab.History, "History", Icon.history),
    PillTab(GitTab.PullRequests, "Pull requests", Icon.pullRequests),
    PillTab(GitTab.Actions, "Actions", Icon.actions),
    PillTab(GitTab.Conflicts, "Conflicts", Icon.warning, badge = copy.conflicted.size)
      .takeIf { copy.conflicted.isNotEmpty() || status?.inProgress != null || view.tab == GitTab.Conflicts },
  )
  val generation by workspace.generation.collectAsState()
  var refs by remember(workspace) { mutableStateOf(GitRefs.Empty) }
  LaunchedEffect(workspace, generation, status?.branch) { workspace.refs()?.let { refs = it } }
  var dialog by remember(workspace) { mutableStateOf<RefDialog?>(null) }
  val sessions by host.sessionsByRepo.collectAsState()
  // The host keeps branch management to the project root; a worktree session's branch is its own.
  val session = sessions.values.flatten().firstOrNull { it.id == sessionId }
  val manages = session?.kind == RemoteSessionKind.projectRoot
  androidx.compose.foundation.layout.BoxWithConstraints(modifier.fillMaxSize()) {
  // The refs sidebar gives way first when the panel is narrow; the pills still reach every view.
  val showsRefs = maxWidth >= 860.dp || view is GitRoute.Branches || view is GitRoute.Tags
  Row(Modifier.fillMaxSize().background(theme.bg)) {
    if (showsRefs) GitSidebar(workspace, refs, view, manages, go) { dialog = it }
    Column(Modifier.weight(1f).fillMaxSize()) {
      Row(
        Modifier.fillMaxWidth().height(44.dp).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f)) {
          val narrow = maxWidth < 520.dp
          Row(verticalAlignment = Alignment.CenterVertically) {
            PillTabBar(tabs, view.tab, { go(it.route) }, compact = true, iconsOnly = narrow)
            Box(Modifier.weight(1f))
            status?.let { Text(branchSummary(it), color = theme.textMuted, style = argusFont(12), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
          }
        }
      }
      GitFailureBanner(workspace)
      Box(Modifier.weight(1f).fillMaxWidth()) {
        when (view.tab) {
          GitTab.Changes -> WorkingCopyView(workspace, view as? GitRoute.WorkingFile, go)
          GitTab.History -> HistoryView(workspace, view, go, ask = if (manages) ({ dialog = it }) else null)
          GitTab.PullRequests -> PullRequestsView(
            host, session?.repoRoot ?: "", view as? GitRoute.PullRequest, go, openExternal,
            sessionPullRequest = session?.pullRequest?.let { pr -> pullRequestRepo(pr.url)?.let { it to pr.number.toInt() } },
          )
          GitTab.Actions -> ActionsView(host, sessionId, view, go, openExternal)
          GitTab.Conflicts -> ConflictsView(workspace, view as? GitRoute.ConflictFile, go)
        }
      }
    }
  }
  }
  RefDialogHost(workspace, dialog, onDismiss = { dialog = null }, reopen = { dialog = it })
}

internal fun branchSummary(status: dev.houwert.argus.kit.protocol.generated.GitStatus): String = buildString {
  append(if (status.detached) "Detached HEAD" else status.branch)
  val ahead = status.ahead.toInt()
  val behind = status.behind.toInt()
  if (ahead > 0) append("  ↑$ahead")
  if (behind > 0) append("  ↓$behind")
}

/**
 * The session's [GitWorkspace], loaded and kept fresh: the host watches the worktree while the panel
 * is open and says `git_status_changed` whenever it moves.
 */
@Composable
internal fun rememberGitWorkspace(host: HostStore, sessionId: String): GitWorkspace {
  val workspace = remember(host, sessionId) { GitWorkspace(sessionId) { host.backend } }
  val scope = rememberCoroutineScope()
  val connection by host.connection.collectAsState()
  LaunchedEffect(workspace, connection) { workspace.refresh() }
  DisposableEffect(workspace) {
    scope.launch { runCatching { host.backend?.request(Commands.WatchSession, CommandsTypes.WatchSessionParams(sessionId)) } }
    val stop = host.observeIpc { channel, args, _ ->
      val changed = channel == "git_status_changed" &&
        ((args.firstOrNull() as? JsonObject)?.get("sessionId") as? JsonPrimitive)?.content == sessionId
      if (changed) scope.launch { workspace.refresh() }
    }
    // No unwatch: the host's watcher is shared with every other view of the session.
    onDispose { stop() }
  }
  return workspace
}
