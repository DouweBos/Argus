package dev.houwert.argus.desktop.git

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.screens.git.ActionJobLog
import dev.houwert.argus.app.screens.git.ActionRunDetail
import dev.houwert.argus.app.screens.git.ActionsRunList
import dev.houwert.argus.app.screens.git.RunWorkflowSheet
import dev.houwert.argus.app.screens.git.rememberActionsStore
import dev.houwert.argus.core.ci.runId
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.icons.Icon

/**
 * The repository's GitHub Actions runs beside the one in the route: its jobs, steps, annotations
 * and artifacts, or with `job` that job's log. Rerun, cancel and running a workflow need the
 * connection's control tier.
 */
@Composable
internal fun ActionsView(host: HostStore, sessionId: String, view: GitRoute, go: (GitRoute) -> Unit, openExternal: (String) -> Unit) {
  val focused = view as? GitRoute.Actions ?: GitRoute.Actions()
  val store = rememberActionsStore(host, sessionId)
  val control = "control" in host.capabilities.collectAsState().value
  val saver = remember(host) { desktopArtifactSaver(host) }
  var dispatching by remember { mutableStateOf(false) }
  val openWorkflowFile: (String, String) -> Unit = { path, ref -> go(GitRoute.ActionsWorkflowFile(path, ref)) }
  if (dispatching) RunWorkflowSheet(host, store) { dispatching = false }

  val list = @Composable {
    ActionsRunList(
      host, store, focused.run, onOpen = { go(GitRoute.Actions(it.runId)) }, compact = true,
      onRunWorkflow = if (control) ({ dispatching = true }) else null,
      openWorkflowFile = openWorkflowFile,
    )
  }
  if (view is GitRoute.ActionsWorkflowFile) {
    SplitPanes(leftWidth = 360.dp, left = list) { WorkflowFilePane(store, view, go) }
    return
  }
  val run = focused.run
  if (run == null) {
    list()
    return
  }
  SplitPanes(leftWidth = 360.dp, left = list) {
    val job = focused.job
    if (job == null) {
      ActionRunDetail(
        host, store, run, control = control,
        openJob = { go(GitRoute.Actions(run, it.id.toLong())) },
        openExternal = openExternal,
        openWorkflowFile = openWorkflowFile,
        artifactSaver = saver,
      )
    } else {
      Column(Modifier.fillMaxSize()) {
        Btn("Back to the run", Modifier.padding(start = 8.dp, top = 8.dp), tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icon.chevronLeft) {
          go(GitRoute.Actions(run))
        }
        ActionJobLog(host, store, run, job, openExternal, Modifier.weight(1f))
      }
    }
  }
}
