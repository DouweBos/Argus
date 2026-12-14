package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.CiWorkflowFileHeader
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.ci.runId
import dev.houwert.argus.ui.icons.Icon as Icons
import kotlinx.coroutines.launch

/** The session's repository's GitHub Actions runs, filtered; a run opens its own screen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ActionsScreen(sessionId: String, label: String) {
  val host = LocalAppStore.current.host
  val router = LocalRouter.current
  val scope = rememberCoroutineScope()
  val store = rememberActionsStore(host, sessionId)
  var refreshing by remember { mutableStateOf(false) }
  var dispatching by remember { mutableStateOf(false) }
  val actions = if (hasControl()) listOf(BarAction("Run workflow", Icons.play) { dispatching = true }) else emptyList()
  if (dispatching) RunWorkflowSheet(host, store) { dispatching = false }
  GitScaffold("Actions · $label", actions) {
    PullToRefreshBox(refreshing, onRefresh = {
      refreshing = true
      scope.launch {
        store.refresh()
        refreshing = false
      }
    }, Modifier.fillMaxSize()) {
      ActionsRunList(
        host, store, selected = null,
        onOpen = { run -> router.push(Route.ActionRun(sessionId, run.runId, "${run.workflowName} #${run.number.toInt()}")) },
        openWorkflowFile = { path, ref -> router.push(Route.ActionWorkflowFile(sessionId, path, ref)) },
      )
    }
  }
}

/** One run's jobs, steps and annotations; rerun and cancel with control. A job opens its log. */
@Composable
fun ActionRunScreen(sessionId: String, runId: Long, label: String, artifactSaver: ArtifactSaver? = null) {
  val host = LocalAppStore.current.host
  val router = LocalRouter.current
  val uri = LocalUriHandler.current
  val store = rememberActionsStore(host, sessionId)
  val run = store.runById.collectAsState().value[runId]
  GitScaffold(run?.let { "${it.workflowName} #${it.number.toInt()}" } ?: label) {
    ActionRunDetail(
      host, store, runId, hasControl(),
      openJob = { job -> router.push(Route.ActionJob(sessionId, runId, job.id.toLong(), job.name)) },
      openExternal = { runCatching { uri.openUri(it) } },
      openWorkflowFile = { path, ref -> router.push(Route.ActionWorkflowFile(sessionId, path, ref)) },
      artifactSaver = artifactSaver,
    )
  }
}

/** A workflow file at a commit, read-only. */
@Composable
fun ActionWorkflowFileScreen(sessionId: String, path: String, ref: String) {
  val store = rememberActionsStore(LocalAppStore.current.host, sessionId)
  GitScaffold(path.substringAfterLast('/')) {
    Column {
      CiWorkflowFileHeader(path, ref, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
      WorkflowFileView(store, path, ref, Modifier.weight(1f))
    }
  }
}

/** One job's log. */
@Composable
fun ActionJobScreen(sessionId: String, runId: Long, jobId: Long, label: String) {
  val host = LocalAppStore.current.host
  val uri = LocalUriHandler.current
  val store = rememberActionsStore(host, sessionId)
  GitScaffold(label) {
    ActionJobLog(host, store, runId, jobId, openExternal = { runCatching { uri.openUri(it) } })
  }
}
