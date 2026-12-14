package dev.houwert.argus.core.ci

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.CiAnnotation
import dev.houwert.argus.kit.protocol.generated.CiArtifact
import dev.houwert.argus.kit.protocol.generated.CiArtifactFile
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiJob
import dev.houwert.argus.kit.protocol.generated.CiJobLog
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiRunQuery
import dev.houwert.argus.kit.protocol.generated.CiWorkflow
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * A session's repository's GitHub Actions: the filtered run list, paged, and each opened run's
 * jobs, annotations and logs. Rerun and cancel are counted by the computer, not here.
 */
class ActionsStore(private val host: HostStore, val sessionId: String) {
  private val _runs = MutableStateFlow(emptyList<CiRun>())
  val runs: StateFlow<List<CiRun>> = _runs.asStateFlow()
  private val _totalCount = MutableStateFlow(0)
  val totalCount: StateFlow<Int> = _totalCount.asStateFlow()
  private val _filter = MutableStateFlow(CiRunFilter())
  val filter: StateFlow<CiRunFilter> = _filter.asStateFlow()
  private val _workflows = MutableStateFlow(emptyList<CiWorkflow>())
  val workflows: StateFlow<List<CiWorkflow>> = _workflows.asStateFlow()
  private val _loaded = MutableStateFlow(false)
  val loaded: StateFlow<Boolean> = _loaded.asStateFlow()
  private val _loadingMore = MutableStateFlow(false)
  val loadingMore: StateFlow<Boolean> = _loadingMore.asStateFlow()
  /** Why the list couldn't load: `gh` missing, the repo not on GitHub. */
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()
  /** Why a rerun or cancel failed, for the run's screen. */
  private val _actionError = MutableStateFlow<String?>(null)
  val actionError: StateFlow<String?> = _actionError.asStateFlow()

  private val _runById = MutableStateFlow(emptyMap<Long, CiRun>())
  val runById: StateFlow<Map<Long, CiRun>> = _runById.asStateFlow()
  private val _jobsByRun = MutableStateFlow(emptyMap<Long, List<CiJob>>())
  val jobsByRun: StateFlow<Map<Long, List<CiJob>>> = _jobsByRun.asStateFlow()
  private val _annotationsByJob = MutableStateFlow(emptyMap<Long, List<CiAnnotation>>())
  val annotationsByJob: StateFlow<Map<Long, List<CiAnnotation>>> = _annotationsByJob.asStateFlow()
  private val _logByJob = MutableStateFlow(emptyMap<Long, CiJobLog>())
  val logByJob: StateFlow<Map<Long, CiJobLog>> = _logByJob.asStateFlow()

  private var page = 1

  val hasMore: Boolean get() = _runs.value.size < _totalCount.value

  fun setFilter(filter: CiRunFilter) {
    if (filter == _filter.value) return
    _filter.value = filter
    _runs.value = emptyList()
    _totalCount.value = 0
    _loaded.value = false
    page = 1
  }

  /** The first page again, keeping any older pages already listed beneath it. */
  suspend fun refresh() {
    val backend = host.backend ?: return
    val filter = _filter.value
    try {
      val result = backend.request(Methods.ActionsRuns, MethodsTypes.ActionsRunsParams(sessionId, query(filter, 1)))
      // A filter changed mid-request answers for the old one.
      if (filter != _filter.value) return
      _runs.value = Ci.mergeFirstPage(result.runs, _runs.value)
      _totalCount.value = result.totalCount.toInt()
      _runById.update { map -> map + result.runs.associateBy { it.runId } }
      _error.value = null
    } catch (e: Exception) {
      if (HostStore.isQuiet(e)) return
      fail(_error, "Couldn't read workflow runs", e)
    }
    _loaded.value = true
  }

  suspend fun loadMore() {
    val backend = host.backend ?: return
    if (_loadingMore.value || !hasMore) return
    val filter = _filter.value
    _loadingMore.value = true
    try {
      val next = page + 1
      val result = backend.request(Methods.ActionsRuns, MethodsTypes.ActionsRunsParams(sessionId, query(filter, next)))
      if (filter != _filter.value) return
      val ids = _runs.value.mapTo(HashSet()) { it.id }
      _runs.value = _runs.value + result.runs.filter { it.id !in ids }
      _totalCount.value = result.totalCount.toInt()
      page = next
    } catch (e: Exception) {
      if (!HostStore.isQuiet(e)) fail(_error, "Couldn't read more workflow runs", e)
    } finally {
      _loadingMore.value = false
    }
  }

  /** The repository's workflows, for the filter; a failure leaves it empty rather than shouting twice. */
  suspend fun loadWorkflows() {
    val backend = host.backend ?: return
    runCatching { backend.request(Methods.ActionsWorkflows, MethodsTypes.ActionsWorkflowsParams(sessionId)).workflows }
      .onSuccess { _workflows.value = it }
  }

  /** One run and its jobs (steps included); throws for the screen to show. */
  suspend fun loadRun(runId: Long) {
    val backend = host.backend ?: return
    val run = backend.request(Methods.ActionsRun, MethodsTypes.ActionsRunParams(sessionId, runId)).run
    _runById.update { it + (runId to run) }
    _runs.update { list -> list.map { if (it.runId == runId) run else it } }
    val jobs = backend.request(Methods.ActionsJobs, MethodsTypes.ActionsJobsParams(sessionId, runId)).jobs
    _jobsByRun.update { it + (runId to jobs) }
  }

  suspend fun loadAnnotations(jobId: Long) {
    val backend = host.backend ?: return
    runCatching { backend.request(Methods.ActionsAnnotations, MethodsTypes.ActionsAnnotationsParams(sessionId, jobId)).annotations }
      .onSuccess { list -> _annotationsByJob.update { it + (jobId to list) } }
  }

  /** The job's log, tail-capped by the computer; throws for the screen to show. */
  suspend fun loadLog(jobId: Long) {
    val backend = host.backend ?: return
    val log = backend.request(Methods.ActionsJobLog, MethodsTypes.ActionsJobLogParams(sessionId, jobId)).log
    _logByJob.update { it + (jobId to log) }
  }

  suspend fun artifacts(runId: Long): List<CiArtifact> {
    val backend = host.backend ?: return emptyList()
    return backend.request(Methods.ActionsArtifacts, MethodsTypes.ActionsArtifactsParams(sessionId, runId)).artifacts
  }

  /** The artifact's zip, base64; the computer refuses large or expired ones with a reason. Throws. */
  suspend fun downloadArtifact(artifactId: Long): CiArtifactFile {
    val backend = host.backend ?: throw IllegalStateException("Not connected to a computer.")
    return backend.request(Methods.ActionsArtifactDownload, MethodsTypes.ActionsArtifactDownloadParams(sessionId, artifactId)).file
  }

  /** Whether a workflow can be run by hand at [ref], and its inputs. Throws. */
  suspend fun dispatchForm(path: String, ref: String): CiDispatchForm {
    val backend = host.backend ?: throw IllegalStateException("Not connected to a computer.")
    return backend.request(Methods.ActionsDispatchForm, MethodsTypes.ActionsDispatchFormParams(sessionId, path, ref)).form
  }

  /** The workflow file as it is at [ref]. Throws. */
  suspend fun workflowFile(path: String, ref: String): String {
    val backend = host.backend ?: throw IllegalStateException("Not connected to a computer.")
    return backend.request(Methods.ActionsWorkflowFile, MethodsTypes.ActionsWorkflowFileParams(sessionId, path, ref)).text
  }

  /** Runs a workflow by hand; throws for the sheet to show. The new run shows up on the next refresh. */
  suspend fun dispatch(workflowId: Long, ref: String, inputs: Map<String, String>): Boolean {
    val backend = host.backend ?: return false
    val accepted = backend.request(
      Methods.ActionsDispatch, MethodsTypes.ActionsDispatchParams(sessionId, workflowId, ref, inputs.takeIf { it.isNotEmpty() }),
    ).accepted
    if (accepted) refresh()
    return accepted
  }

  suspend fun rerun(runId: Long, failedOnly: Boolean): Boolean = act("Couldn't rerun that workflow", runId) { backend ->
    backend.request(Methods.ActionsRerun, MethodsTypes.ActionsRerunParams(sessionId, runId, failedOnly.takeIf { it })).accepted
  }

  suspend fun cancel(runId: Long): Boolean = act("Couldn't cancel that run", runId) { backend ->
    backend.request(Methods.ActionsCancel, MethodsTypes.ActionsCancelParams(sessionId, runId)).accepted
  }

  fun clearActionError() {
    _actionError.value = null
  }

  private suspend fun act(summary: String, runId: Long, call: suspend (dev.houwert.argus.core.backend.HostBackend) -> Boolean): Boolean {
    val backend = host.backend ?: return false
    return try {
      val accepted = call(backend)
      _actionError.value = if (accepted) null else "$summary — GitHub didn't accept it."
      // GitHub takes a moment to flip the run back to queued; the poll picks up the rest.
      runCatching { loadRun(runId) }
      accepted
    } catch (e: Exception) {
      fail(_actionError, summary, e)
      false
    }
  }

  private fun query(filter: CiRunFilter, page: Int) = CiRunQuery(
    workflowId = filter.workflowId,
    branch = filter.branch,
    status = filter.status,
    limit = Ci.PAGE_SIZE.toLong(),
    page = page.toLong(),
  )

  private fun fail(into: MutableStateFlow<String?>, summary: String, error: Throwable) {
    if (HostStore.isQuiet(error)) return
    into.value = "$summary — ${HostStore.describe(error)}"
    host.hooks.errorReported(error, "actions")
  }
}
