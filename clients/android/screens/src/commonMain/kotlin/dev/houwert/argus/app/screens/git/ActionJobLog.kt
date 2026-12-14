package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.core.ci.Ci
import dev.houwert.argus.core.ci.CiLog
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.ui.components.BodyText
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.CiLogView
import dev.houwert.argus.ui.components.CiStatusBadge
import dev.houwert.argus.ui.components.CiStepRow
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.icons.Icon as Icons
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/**
 * One job's log, timestamps stripped, opened at its end. While the job runs GitHub has no log
 * to give, so its steps stand in, refreshing, until it does.
 */
@Composable
fun ActionJobLog(
  host: HostStore,
  store: ActionsStore,
  runId: Long,
  jobId: Long,
  openExternal: (String) -> Unit,
  modifier: Modifier = Modifier,
) {
  val connection by host.connection.collectAsState()
  val jobsByRun by store.jobsByRun.collectAsState()
  val logs by store.logByJob.collectAsState()
  val scope = rememberCoroutineScope()
  var failure by remember(jobId) { mutableStateOf<String?>(null) }
  val job = jobsByRun[runId]?.firstOrNull { it.id.toLong() == jobId }
  suspend fun loadLog() {
    try {
      store.loadLog(jobId)
      failure = null
    } catch (e: Exception) {
      if (!HostStore.isQuiet(e)) failure = HostStore.describe(e)
    }
  }
  LaunchedEffect(runId, jobId) {
    if (job == null) runCatching { store.loadRun(runId) }.onFailure { if (!HostStore.isQuiet(it)) failure = HostStore.describe(it) }
    loadLog()
  }
  val active = job?.status?.isActive == true
  LiveRefresh(connection == Transport.State.Ready && active, 5.seconds) {
    runCatching { store.loadRun(runId) }
    loadLog()
  }
  // The job settling is when GitHub publishes the whole log.
  LaunchedEffect(active) { if (!active && job != null) loadLog() }
  val log = logs[jobId]
  val lines = remember(log?.text) { log?.text?.let(CiLog::lines) }

  Column(modifier.fillMaxSize()) {
    if (job != null) {
      Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        BodyText(job.name, Modifier.weight(1f), maxLines = 1)
        Ci.duration(job.startedAt, job.completedAt)?.let { MutedText(it, maxLines = 1) }
        CiStatusBadge(job.status)
      }
    }
    when {
      lines != null && lines.isNotEmpty() -> CiLogView(lines, log?.truncated == true, Modifier.weight(1f).fillMaxWidth())
      job != null && (active || failure != null) && job.steps.isNotEmpty() ->
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
          MutedText(if (active) "GitHub publishes the log once the job finishes." else PullRequestLabels.explain(failure.orEmpty()), Modifier.padding(bottom = 8.dp))
          for (step in job.steps) CiStepRow(step)
        }
      failure != null -> EmptyState(Icons.actions, "Couldn't load this log", Modifier.weight(1f), body = PullRequestLabels.explain(failure.orEmpty())) {
        Btn("Try again", tone = ButtonTone.Secondary, small = true, hugs = true) { scope.launch { loadLog() } }
        job?.let { Btn("Open on GitHub", tone = ButtonTone.Ghost, small = true, hugs = true) { openExternal(it.url) } }
      }
      lines != null -> EmptyState(Icons.actions, "This log is empty", Modifier.weight(1f))
      else -> Loading("Loading the log", Modifier.weight(1f))
    }
  }
}
