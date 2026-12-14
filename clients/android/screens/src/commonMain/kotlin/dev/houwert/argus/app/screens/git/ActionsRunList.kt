package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.core.ci.CiRunFilter
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.core.ci.label
import dev.houwert.argus.core.ci.runId
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Chip
import dev.houwert.argus.ui.components.CiRunRow
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.LoadPhaseBox
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.Tone
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/** The session's [ActionsStore], kept for as long as the screen shows that session. */
@Composable
fun rememberActionsStore(host: HostStore, sessionId: String): ActionsStore = remember(host, sessionId) { ActionsStore(host, sessionId) }

/**
 * The repository's workflow runs, newest first, under status, branch and workflow filters; more
 * pages as you reach the end. Polls quickly while a listed run is queued or running.
 */
@Composable
fun ActionsRunList(
  host: HostStore,
  store: ActionsStore,
  selected: Long?,
  onOpen: (CiRun) -> Unit,
  modifier: Modifier = Modifier,
  compact: Boolean = false,
  /** A "Run workflow" button beside the filters, where the screen has no toolbar for it. */
  onRunWorkflow: (() -> Unit)? = null,
  openWorkflowFile: ((path: String, ref: String) -> Unit)? = null,
) {
  val scope = rememberCoroutineScope()
  val connection by host.connection.collectAsState()
  val runs by store.runs.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  val total by store.totalCount.collectAsState()
  val loadingMore by store.loadingMore.collectAsState()
  val filter by store.filter.collectAsState()
  LaunchedEffect(store) { store.loadWorkflows() }
  LaunchedEffect(store, filter) { store.refresh() }
  val live = runs.any { it.status.isActive }
  LiveRefresh(connection == Transport.State.Ready, if (live) 5.seconds else 30.seconds) { store.refresh() }

  Column(modifier.fillMaxSize()) {
    ActionsFilters(host, store, Modifier.padding(horizontal = if (compact) 12.dp else 16.dp, vertical = 8.dp), onRunWorkflow, openWorkflowFile)
    LoadPhaseBox(
      loaded, error?.let(PullRequestLabels::explain), runs.isEmpty(), Modifier.weight(1f).fillMaxWidth(),
      loadingLabel = "Loading workflow runs", failedTitle = "Couldn't fetch workflow runs",
      onRetry = { scope.launch { store.refresh() } },
      empty = {
        EmptyState(
          Icons.actions, if (filter.isEmpty) "No workflow runs" else "No matching runs",
          body = if (filter.isEmpty) "GitHub Actions hasn't run anything in this repository yet." else "Nothing matches these filters.",
        ) {
          if (!filter.isEmpty) Btn("Clear filters", tone = ButtonTone.Secondary, small = true, hugs = true) { store.setFilter(CiRunFilter()) }
        }
      },
    ) {
      LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 16.dp)) {
        error?.let { item(key = "error") { Banner(PullRequestLabels.explain(it), Modifier.padding(horizontal = 16.dp), tone = Tone.Danger) } }
        items(runs, key = { it.id }) { run ->
          CiRunRow(run, selected = run.runId == selected, compact = compact) { onOpen(run) }
        }
        if (store.hasMore) {
          item(key = "more") {
            LaunchedEffect(runs.size) { store.loadMore() }
            Box(Modifier.fillMaxWidth().padding(12.dp), contentAlignment = Alignment.Center) {
              if (loadingMore) MutedText("Loading more runs") else Btn("Load more", tone = ButtonTone.Ghost, small = true, hugs = true) { scope.launch { store.loadMore() } }
            }
          }
        } else if (runs.isNotEmpty()) {
          item(key = "count") {
            MutedText(if (total == 1) "1 run" else "$total runs", Modifier.fillMaxWidth().padding(12.dp))
          }
        }
      }
    }
  }
}

/**
 * Status, branch and workflow, each an in-place menu; the session's own branch is offered first.
 * A picked workflow's file is a tap away, at its newest listed run's commit.
 */
@Composable
fun ActionsFilters(
  host: HostStore,
  store: ActionsStore,
  modifier: Modifier = Modifier,
  onRunWorkflow: (() -> Unit)? = null,
  openWorkflowFile: ((path: String, ref: String) -> Unit)? = null,
) {
  val filter by store.filter.collectAsState()
  val workflows by store.workflows.collectAsState()
  val runs by store.runs.collectAsState()
  val sessionBranch = host.session(store.sessionId)?.branch
  val branches = remember(runs, sessionBranch, filter.branch) {
    (listOfNotNull(sessionBranch, filter.branch) + runs.mapNotNull { it.branch }).distinct()
  }
  val statuses = listOf(CiStatus.inProgress, CiStatus.queued, CiStatus.failure, CiStatus.success, CiStatus.cancelled)
  FlowRow(modifier.fillMaxWidth(), spacing = 6.dp, rowSpacing = 6.dp, packed = true) {
    MenuChip<CiStatus?>(
      "Status", filter.status,
      listOf(PickerOption<CiStatus?>(null, "Any status")) + statuses.map { PickerOption<CiStatus?>(it, it.label) },
      { store.setFilter(filter.copy(status = it)) },
      icon = Icons.filter,
    )
    MenuChip<String?>(
      "Branch", filter.branch,
      listOf(PickerOption<String?>(null, "Any branch")) + branches.map { PickerOption<String?>(it, it, hint = if (it == sessionBranch) "This session" else null) },
      { store.setFilter(filter.copy(branch = it)) },
      icon = Icons.branch, mono = filter.branch != null,
    )
    if (workflows.isNotEmpty()) {
      MenuChip<Long?>(
        "Workflow", filter.workflowId,
        listOf(PickerOption<Long?>(null, "Any workflow")) + workflows.map { PickerOption<Long?>(it.id.toLong(), it.name, hint = it.path.substringAfterLast('/')) },
        { store.setFilter(filter.copy(workflowId = it)) },
        icon = Icons.actions,
      )
    }
    val workflow = workflows.firstOrNull { it.id.toLong() == filter.workflowId }
    if (workflow != null && openWorkflowFile != null) {
      val ref = runs.firstOrNull { it.workflowId == workflow.id }?.headSha ?: filter.branch ?: sessionBranch
      if (ref != null) Chip("Workflow file", icon = Icons.file) { openWorkflowFile(workflow.path, ref) }
    }
    onRunWorkflow?.let { Chip("Run workflow", icon = Icons.play, tone = Tone.Accent, onClick = it) }
  }
}
