package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import dev.houwert.argus.core.ci.bySeverity
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.CiArtifact
import dev.houwert.argus.kit.protocol.generated.CiJob
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.BodyText
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.CiAnnotationRow
import dev.houwert.argus.ui.components.CiJobRow
import dev.houwert.argus.ui.components.CiStatusBadge
import dev.houwert.argus.ui.components.CiStepRow
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.Screen
import dev.houwert.argus.ui.components.SectionHeader
import dev.houwert.argus.ui.components.eventLabel
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.Tone
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.launch

/**
 * One workflow run: what it ran on, its jobs with their steps, what finished jobs annotated, its
 * artifacts to download, its workflow file, and with control rerun or cancel. Polls while the run
 * is queued or going.
 */
@Composable
fun ActionRunDetail(
  host: HostStore,
  store: ActionsStore,
  runId: Long,
  control: Boolean,
  openJob: (CiJob) -> Unit,
  openExternal: (String) -> Unit,
  openWorkflowFile: (path: String, ref: String) -> Unit,
  modifier: Modifier = Modifier,
  selectedJob: Long? = null,
  /** Null where nothing can save a file; the list still shows. */
  artifactSaver: ArtifactSaver? = null,
) {
  val connection by host.connection.collectAsState()
  val runs by store.runById.collectAsState()
  val jobsByRun by store.jobsByRun.collectAsState()
  val annotationsByJob by store.annotationsByJob.collectAsState()
  val actionError by store.actionError.collectAsState()
  var failure by remember(runId) { mutableStateOf<String?>(null) }
  var artifacts by remember(runId) { mutableStateOf<List<CiArtifact>>(emptyList()) }
  val scope = rememberCoroutineScope()
  suspend fun load() {
    try {
      store.loadRun(runId)
      failure = null
    } catch (e: Exception) {
      if (!HostStore.isQuiet(e)) failure = HostStore.describe(e)
    }
  }
  LaunchedEffect(runId) {
    store.clearActionError()
    load()
    artifacts = runCatching { store.artifacts(runId) }.getOrDefault(emptyList())
  }
  val run = runs[runId]
  val jobs = jobsByRun[runId]
  LiveRefresh(connection == Transport.State.Ready && (run?.status?.isActive == true || jobs.orEmpty().any { it.status.isActive }), 5.seconds) { load() }
  // Annotations only settle once a job has; a running one's would come back empty.
  val finishedJobs = jobs.orEmpty().filter { !it.status.isActive }.map { it.id.toLong() }
  LaunchedEffect(finishedJobs) { for (id in finishedJobs) if (id !in annotationsByJob) store.loadAnnotations(id) }

  if (run == null) {
    val reason = failure
    if (reason == null) Loading("Loading the run", modifier.fillMaxSize())
    else EmptyState(Icons.actions, "Couldn't load this run", modifier, body = PullRequestLabels.explain(reason)) {
      Btn("Try again", tone = ButtonTone.Secondary, small = true, hugs = true) { scope.launch { load() } }
    }
    return
  }
  Screen(modifier) {
    RunHeader(run, control, store, openExternal, openWorkflowFile)
    actionError?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearActionError) }
    failure?.let { Banner(PullRequestLabels.explain(it), tone = Tone.Danger) }
    SectionHeader("Jobs", count = jobs?.size)
    when {
      jobs == null -> Loading("Loading jobs")
      jobs.isEmpty() -> MutedText(if (run.status.isActive) "Waiting for a runner to pick this up." else "This run had no jobs.")
      else -> Card {
        for (job in jobs) {
          CiJobRow(job, selected = job.id.toLong() == selectedJob) { openJob(job) }
          // Settled green jobs fold to their row; the ones worth reading show their steps.
          if (job.status != CiStatus.success && job.status != CiStatus.skipped) for (step in job.steps) CiStepRow(step)
        }
      }
    }
    val annotations = finishedJobs.flatMap { id -> annotationsByJob[id].orEmpty() }.bySeverity
    if (annotations.isNotEmpty()) {
      SectionHeader("Annotations", count = annotations.size)
      Card { for (annotation in annotations) CiAnnotationRow(annotation) }
    }
    if (artifacts.isNotEmpty()) {
      SectionHeader("Artifacts", count = artifacts.size)
      ArtifactsCard(store, run, artifacts, artifactSaver, openExternal)
    }
  }
}

@Composable
private fun RunHeader(run: CiRun, control: Boolean, store: ActionsStore, openExternal: (String) -> Unit, openWorkflowFile: (String, String) -> Unit) {
  val scope = rememberCoroutineScope()
  var busy by remember(run.id) { mutableStateOf(false) }
  var confirmingCancel by remember(run.id) { mutableStateOf(false) }
  val runId = run.id.toLong()
  fun act(block: suspend () -> Unit) {
    busy = true
    scope.launch {
      block()
      busy = false
    }
  }
  Card {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      MutedText("${run.workflowName} #${run.number.toInt()}" + if (run.attempt > 1) " · attempt ${run.attempt.toInt()}" else "", Modifier.weight(1f), maxLines = 1)
      CiStatusBadge(run.status)
    }
    BodyText(run.title, maxLines = 3)
    MutedText(
      listOfNotNull(
        run.branch, "${eventLabel(run.event)} by ${run.actor}", PullRequestLabels.relative(run.createdAt),
        Ci.duration(run.startedAt ?: run.createdAt, if (run.status.isActive) null else run.updatedAt), run.headSha.take(7),
      ).joinToString(" · "),
      maxLines = 2,
    )
    FlowRow(Modifier.fillMaxWidth(), spacing = 8.dp, rowSpacing = 8.dp, packed = true) {
      if (control) {
        if (run.status.isActive) {
          Btn("Cancel run", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icons.stop, enabled = !busy) { confirmingCancel = true }
        } else {
          if (run.status == CiStatus.failure || run.status == CiStatus.cancelled) {
            Btn("Rerun failed jobs", small = true, hugs = true, icon = Icons.refresh, busy = busy, enabled = !busy) { act { store.rerun(runId, failedOnly = true) } }
          }
          Btn("Rerun all jobs", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icons.refresh, enabled = !busy) { act { store.rerun(runId, failedOnly = false) } }
        }
      }
      Btn("Workflow file", tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icons.file) { openWorkflowFile(run.workflowPath, run.headSha) }
      Btn("Open on GitHub", tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icons.openExternal) { openExternal(run.url) }
    }
  }
  if (confirmingCancel) {
    ConfirmDialog(
      "Cancel this run?", "Its jobs stop where they are. You can rerun it afterwards.", "Cancel run", destructive = true,
      onDismiss = { confirmingCancel = false },
    ) { act { store.cancel(runId) } }
  }
}
