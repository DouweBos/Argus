package dev.houwert.argus.desktop.git

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.desktop.shell.CenterView
import dev.houwert.argus.desktop.shell.DesktopSlots
import dev.houwert.argus.desktop.shell.RuntimeTab
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import androidx.compose.runtime.remember
import dev.houwert.argus.core.pullrequests.PullRequestsStore
import dev.houwert.argus.core.pullrequests.pullRequestRepo
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.icons.Icon

object GitTabs {
  const val DIFF = "diff"
  const val PULL_REQUEST = "pull_request"
}

/** The git client: `/sessions/:id/git/:view` in the center, the diff and pull request tabs beside it. */
fun DesktopSlots.registerGit() {
  register(
    CenterView("git", handles = { it.gitView != null }) { scope ->
      val route = scope.route as? ArgusRoute.SessionGit ?: return@CenterView
      GitPanel(scope.context.host, route.id, route.view, scope.context::navigate, openExternal = scope.context::openExternal)
    },
  )
  register(
    RuntimeTab(GitTabs.DIFF, "Diff", Icon.changes, order = 30) { scope -> SessionDiffTab(scope) },
  )
  register(
    RuntimeTab(GitTabs.PULL_REQUEST, "Pull Request", Icon.pullRequest, order = 40) { scope -> SessionPullRequestTab(scope) },
  )
}

/** The session's own pull request beside its agent: checks, conversation, files and merging. */
@Composable
private fun SessionPullRequestTab(scope: RuntimeTabScope) {
  val sessionId = scope.sessionId ?: return
  val sessions by scope.context.host.sessionsByRepo.collectAsState()
  val pr = sessions.values.flatten().firstOrNull { it.id == sessionId }?.pullRequest
  val repo = pr?.url?.let(::pullRequestRepo)
  if (pr == null || repo == null) {
    QuietEmptyState(Icon.pullRequest, "No pull request yet", Modifier.fillMaxSize(), message = "Open one from the session's branch to follow it here.")
    return
  }
  val store = remember(scope.context.host) { PullRequestsStore(scope.context.host) }
  PullRequestDetail(store, repo, pr.number.toInt(), scope.context::openExternal)
}
