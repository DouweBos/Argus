package dev.houwert.argus.app.screens.session

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.stores.CrossProjectRepo
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.isLinkedRepo
import dev.houwert.argus.core.stores.loadGitStatus
import dev.houwert.argus.core.stores.push
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionStatus
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.kit.protocol.isOpen
import dev.houwert.argus.kit.protocol.isUnavailable
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.ProjectBadge
import dev.houwert.argus.ui.icons.Icon as Glyph
import dev.houwert.argus.ui.sessions.CrossProjectLabels
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * One session's git rows in its details: push, its pull request and its changes, where it
 * merges. A cross-project session shows one section of these per repository.
 */
@Composable
fun SessionGitRows(host: HostStore, session: RemoteSession, label: String, control: Boolean, open: (Route) -> Unit) {
  val scope = rememberCoroutineScope()
  val uri = LocalUriHandler.current
  val gitBySession by host.gitStatusBySession.collectAsState()
  val git = gitBySession[session.id]
  val ready = session.status == RemoteSessionStatus.ready && !session.isUnavailable
  var pushing by remember(session.id) { mutableStateOf(false) }
  var createPullRequestUrl by remember(session.id) { mutableStateOf<String?>(null) }

  LaunchedEffect(session.id) {
    if (session.isLinkedRepo && ready) host.loadGitStatus(session.id)
  }

  if (ready && control && session.pushLocked != true) {
    val ahead = git?.ahead?.toInt() ?: 0
    ListRow(
      if (pushing) "Pushing" else "Push",
      icon = Glyph.push,
      value = if (ahead > 0) "↑$ahead" else null,
      tone = if (ahead == 0) Tone.Muted else null,
      chevron = false,
      enabled = !pushing,
      onClick = {
        pushing = true
        scope.launch {
          createPullRequestUrl = host.push(session.id)?.prUrl
          pushing = false
        }
      },
    )
  }
  createPullRequestUrl?.let { url ->
    ListRow("Create pull request", icon = Glyph.pullRequest, onClick = {
      runCatching { uri.openUri(url) }
      createPullRequestUrl = null
    })
  }
  session.pullRequest?.takeIf { it.isOpen }?.let { pr ->
    ListRow(
      "Pull request #${pr.number.toInt()}",
      icon = Glyph.pullRequest,
      value = if (pr.state == SessionPullRequestState.draft) "Draft" else null,
      onClick = {
        val route = SessionDetailsLinks.pullRequestRoute(pr)
        if (route != null) open(route) else runCatching { uri.openUri(pr.url) }
      },
    )
  }
  if (ready) {
    ChangesRow(git, onClick = { open(Route.Changes(session.id, label)) })
    ListRow("Actions", icon = Glyph.actions, onClick = { open(Route.Actions(session.id, label)) })
  }
}

/** The project's badge before a cross-project repository's section header. */
@Composable
fun CrossProjectRepoHeaderBadge(repo: CrossProjectRepo) {
  ProjectBadge(repo.name, key = repo.repoRoot, size = 14.dp)
}

/** After the header, when it's worth a glance: in conflict, or not set up yet. */
@Composable
fun CrossProjectRepoHeaderState(repo: CrossProjectRepo, conflicts: Int) {
  val session = repo.session
  when {
    conflicts > 0 -> Badge(if (conflicts == 1) "1 conflict" else "$conflicts conflicts", tone = Tone.Warning)
    session == null || session.status != RemoteSessionStatus.ready || session.isUnavailable ->
      CrossProjectLabels.state(repo)?.let { Badge(it.first, tone = it.second) }
  }
}
