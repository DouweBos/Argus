package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.core.ci.CiDispatchValues
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiWorkflow
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.CiDispatchFormView
import dev.houwert.argus.ui.components.CiRefField
import dev.houwert.argus.ui.components.FormSheet
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.SectionHeader
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Run a workflow by hand at any branch or tag (the session's branch to start with; the ones seen
 * in runs are suggestions), pick one of the workflows with a `workflow_dispatch` trigger there,
 * fill in its inputs, and send it.
 */
@Composable
fun RunWorkflowSheet(host: HostStore, store: ActionsStore, onDismiss: () -> Unit) {
  val scope = rememberCoroutineScope()
  val workflows by store.workflows.collectAsState()
  val runs by store.runs.collectAsState()
  val sessionBranch = host.session(store.sessionId)?.branch
  val branches = remember(runs, sessionBranch) { (listOfNotNull(sessionBranch) + runs.mapNotNull { it.branch }).distinct() }
  var typed by remember { mutableStateOf(sessionBranch ?: branches.firstOrNull() ?: "main") }
  // What the forms were read at: [typed] once it stops changing.
  var ref by remember { mutableStateOf(typed) }
  LaunchedEffect(typed) {
    delay(600)
    ref = typed.trim()
  }
  // Each enabled workflow's form at [ref]; null while asking.
  var forms by remember { mutableStateOf<List<Pair<CiWorkflow, CiDispatchForm>>?>(null) }
  var picked by remember { mutableStateOf<Long?>(null) }
  var values by remember { mutableStateOf(CiDispatchValues(emptyMap())) }
  var failure by remember { mutableStateOf<String?>(null) }
  var sending by remember { mutableStateOf(false) }
  var showProblems by remember { mutableStateOf(false) }

  LaunchedEffect(Unit) { if (workflows.isEmpty()) store.loadWorkflows() }
  LaunchedEffect(ref, workflows) {
    forms = null
    failure = null
    if (ref.isEmpty()) return@LaunchedEffect
    val answered = coroutineScope {
      workflows.filter { it.enabled }.map { workflow -> async { workflow to runCatching { store.dispatchForm(workflow.path, ref) } } }.awaitAll()
    }
    val dispatchable = answered.mapNotNull { (workflow, form) -> form.getOrNull()?.takeIf { it.dispatchable }?.let { workflow to it } }
    // Every workflow failing is the ref itself: say what GitHub said about it.
    val errors = answered.mapNotNull { it.second.exceptionOrNull() }
    if (answered.isNotEmpty() && errors.size == answered.size && !HostStore.isQuiet(errors.first())) failure = HostStore.describe(errors.first())
    forms = dispatchable
    if (dispatchable.none { it.first.id.toLong() == picked }) picked = dispatchable.firstOrNull()?.first?.id?.toLong()
  }
  val form = forms?.firstOrNull { it.first.id.toLong() == picked }?.second
  LaunchedEffect(form) { values = form?.let(CiDispatchValues::of) ?: CiDispatchValues(emptyMap()) }
  val problems = form?.let { values.problems(it) }.orEmpty()

  FormSheet(
    "Run workflow", onDismiss,
    confirmLabel = if (sending) "Running" else "Run",
    confirmEnabled = form != null && !sending && typed.trim() == ref,
    onConfirm = {
      val chosen = form ?: return@FormSheet
      val id = picked ?: return@FormSheet
      if (problems.isNotEmpty()) {
        showProblems = true
        return@FormSheet
      }
      sending = true
      scope.launch {
        try {
          if (store.dispatch(id, ref, values.inputs(chosen))) onDismiss() else failure = "GitHub didn't accept it."
        } catch (e: Exception) {
          if (!HostStore.isQuiet(e)) failure = HostStore.describe(e)
        }
        sending = false
      }
    },
  ) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
      SectionHeader("Branch or tag")
      CiRefField(typed, { typed = it }, branches)
    }
    val list = forms
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
      SectionHeader("Workflow")
      when {
        list == null -> if (ref.isNotEmpty()) Loading("Finding workflows you can run") else MutedText("Type a branch or tag.")
        list.isEmpty() && failure == null -> MutedText("No workflow on $ref can be run by hand. Add a workflow_dispatch trigger to one.")
        list.isEmpty() -> Unit
        else -> MenuChip(
          "Workflow", picked, list.map { (workflow, _) -> PickerOption<Long?>(workflow.id.toLong(), workflow.name, hint = workflow.path.substringAfterLast('/')) },
          { picked = it }, icon = Icons.actions,
        )
      }
    }
    failure?.let { Banner(PullRequestLabels.explain(it), tone = Tone.Danger) }
    form?.let { CiDispatchFormView(it, values, { next -> values = next }, problems = if (showProblems) problems else emptyList()) }
  }
}
