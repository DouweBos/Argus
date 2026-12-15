package dev.houwert.argus.app.screens.automations

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.AppSection
import dev.houwert.argus.app.telemetry.TelemetryEvent.AutomationOverviewAction
import dev.houwert.argus.core.automations.AutomationSentence
import dev.houwert.argus.core.automations.AutomationStatusLine
import dev.houwert.argus.core.automations.RunStrip
import dev.houwert.argus.core.automations.TrackRecordFunnel
import dev.houwert.argus.core.automations.schedulePreview
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.stores.deleteRunOverGateway
import dev.houwert.argus.core.stores.loadCalibrationOverGateway
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRun
import dev.houwert.argus.ui.automations.AutomationFirstRunCard
import dev.houwert.argus.ui.automations.AutomationIconTile
import dev.houwert.argus.ui.automations.AutomationMemoryPreview
import dev.houwert.argus.ui.automations.AutomationOverviewHeader
import dev.houwert.argus.ui.automations.AutomationRunStrip
import dev.houwert.argus.ui.automations.AutomationRunsSection
import dev.houwert.argus.ui.automations.AutomationStatusRow
import dev.houwert.argus.ui.automations.AutomationTrackRecordFunnel
import dev.houwert.argus.ui.automations.ConfirmDialog
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateAvatar
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** What the Overview reports to its platform's telemetry; [page] only for a sentence link. */
typealias OverviewUsed = (action: AutomationOverviewAction, page: AutomationSection?) -> Unit

/**
 * An automation's Overview: what it does and whether it's working. The header and its sentence,
 * the status line, then the run strip, track record, memory and runs, or the first-run card when
 * it has never run. [settings] is the phone's Settings section at the foot.
 */
@Composable
fun AutomationOverviewBody(
  id: String,
  access: HostAccess,
  onUsed: OverviewUsed,
  openPage: (AutomationSection) -> Unit,
  openRun: (RemoteAutomationRun) -> Unit,
  settings: (@Composable (RemoteAutomationDetail) -> Unit)? = null,
) {
  val app = LocalAppStore.current
  val store = app.automations
  val router = LocalRouter.current
  val automations by store.automations.collectAsState()
  val loaded by store.loaded.collectAsState()
  val detailById by store.detailById.collectAsState()
  val error by store.error.collectAsState()

  LiveRefresh(enabled = access.ready) {
    store.refresh()
    store.loadDetail(id)
    store.loadMemories(id)
    store.loadCalibrationOverGateway(id)
    if (store.sources.value.isEmpty()) store.loadSources()
  }

  val automation = automations.firstOrNull { it.id == id }
  if (automation == null) {
    if (!loaded) {
      Loading("Reading the automation")
    } else {
      EmptyState(Icon.automations, "Automation not found", body = "It may have been deleted on the computer.") {
        Btn("Back to Teammates", hugs = true) { router.show(AppSection.Teammates) }
      }
    }
    return
  }
  val detail = detailById[id]
  OverviewColumn {
    error?.let { Banner(it, tone = Tone.Danger, onDismiss = store::clearError) }
    Header(automation, detail, onUsed, openPage)
    OverviewStatus(automation, detail, access, onUsed, openRun)
    if (detail == null || !loaded) {
      Loading("Reading its runs")
    } else {
      OverviewActivity(automation, detail, access, onUsed, openPage, openRun)
    }
    if (detail != null) settings?.invoke(detail)
  }
}

/** A readable column, at most 880 wide, on the window canvas. */
@Composable
private fun OverviewColumn(content: @Composable ColumnScope.() -> Unit) {
  Box(Modifier.fillMaxSize().background(ArgusTheme.colors.bg), contentAlignment = Alignment.TopCenter) {
    Column(
      Modifier.widthIn(max = 880.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp),
      verticalArrangement = Arrangement.spacedBy(24.dp),
      content = content,
    )
  }
}

@Composable
private fun Header(automation: RemoteAutomation, detail: RemoteAutomationDetail?, onUsed: OverviewUsed, openPage: (AutomationSection) -> Unit) {
  val app = LocalAppStore.current
  val sources by app.automations.sources.collectAsState()
  val projects by app.host.projects.collectAsState()
  val owner = rememberOwner(automation)
  val sentence = detail?.let { d ->
    AutomationSentence.of(
      d,
      projectName = { root -> projects.firstOrNull { it.repoRoot == root }?.name ?: root.trimEnd('/').substringAfterLast('/') },
      sourceLabel = { sid -> sources.firstOrNull { it.id == sid }?.label ?: sid },
    )
  }
  AutomationOverviewHeader(
    automation.name, sentence,
    onLink = { page ->
      onUsed(AutomationOverviewAction.SentenceLink, page)
      openPage(page)
    },
    leading = if (owner != null) ({ TeammateAvatar(owner.name, owner.color, owner.avatar, size = 44.dp) }) else ({ AutomationIconTile() }),
  )
}

@Composable
private fun OverviewStatus(
  automation: RemoteAutomation,
  detail: RemoteAutomationDetail?,
  access: HostAccess,
  onUsed: OverviewUsed,
  openRun: (RemoteAutomationRun) -> Unit,
) {
  val store = LocalAppStore.current.automations
  val scope = rememberCoroutineScope()
  val runs by store.runs.collectAsState()
  val own = runs.filter { it.automationId == automation.id }
  val line = AutomationStatusLine.of(automation, detail, own)
  val upcoming = if (line.state is AutomationStatusLine.State.Scheduled) {
    detail?.schedulePreview(count = 5)?.getOrNull().orEmpty().map { AutomationStatusLine.whenText(it.toEpochMilli().toDouble()) }
  } else {
    emptyList()
  }
  val canAct = line.action != AutomationStatusLine.Action.TurnOn || access.hasControl
  val act: (AutomationStatusLine.Action) -> Unit = { action ->
    onUsed(AutomationOverviewAction.StatusAction, null)
    when (action) {
      is AutomationStatusLine.Action.Open -> own.firstOrNull { it.id == action.runId }?.let(openRun)
      is AutomationStatusLine.Action.OpenRun -> own.firstOrNull { it.id == action.runId }?.let(openRun)
      AutomationStatusLine.Action.TurnOn -> scope.launch { store.setEnabled(automation.id, true) }
    }
  }
  AutomationStatusRow(
    line,
    onAction = act.takeIf { canAct },
    upcoming = upcoming,
  )
}

/** The first-run card, or the strip, track record, memory and runs. */
@Composable
private fun OverviewActivity(
  automation: RemoteAutomation,
  detail: RemoteAutomationDetail,
  access: HostAccess,
  onUsed: OverviewUsed,
  openPage: (AutomationSection) -> Unit,
  openRun: (RemoteAutomationRun) -> Unit,
) {
  val app = LocalAppStore.current
  val store = app.automations
  val scope = rememberCoroutineScope()
  val runs by store.runs.collectAsState()
  val triggering by store.triggering.collectAsState()
  val calibrationById by store.calibrationById.collectAsState()
  val memoriesById by store.memoriesById.collectAsState()
  val sources by store.sources.collectAsState()
  val projects by app.host.projects.collectAsState()
  var deleting by remember { mutableStateOf<RemoteAutomationRun?>(null) }
  val own = runs.filter { it.automationId == automation.id }

  if (own.isEmpty()) {
    val firstRun = AutomationSentence.of(
      detail, AutomationSentence.Tense.FirstRun,
      projectName = { root -> projects.firstOrNull { it.repoRoot == root }?.name ?: root.trimEnd('/').substringAfterLast('/') },
      sourceLabel = { sid -> sources.firstOrNull { it.id == sid }?.label ?: sid },
    )
    AutomationFirstRunCard(
      firstRun.text, AutomationSentence.waitFor(detail), canRun = access.hasControl && access.ready,
      starting = automation.id in triggering,
    ) {
      onUsed(AutomationOverviewAction.FirstRun, null)
      scope.launch { store.runNow(automation.id) }
    }
    return
  }
  AutomationRunStrip(RunStrip.of(own), own) { runId ->
    onUsed(AutomationOverviewAction.StripRun, null)
    own.firstOrNull { it.id == runId }?.let(openRun)
  }
  val calibration = calibrationById[automation.id]
  TrackRecordFunnel.of(calibration)?.let { funnel ->
    val all = calibration?.dismissals.orEmpty().map { TrackRecordFunnel.Dismissal(it.title, it.reason) }
    AutomationTrackRecordFunnel(funnel, all) { onUsed(AutomationOverviewAction.ShowAll, null) }
  }
  memoriesById[automation.id]?.takeIf { it.isNotEmpty() }?.let { memories ->
    AutomationMemoryPreview(memories) {
      onUsed(AutomationOverviewAction.ShowAll, null)
      openPage(AutomationSection.Memory)
    }
  }
  AutomationRunsSection(
    own, access.hasControl, onOpen = openRun,
    onCancel = { run -> scope.launch { store.cancelRun(run.id) } },
    onDelete = { run -> deleting = run },
  )

  deleting?.let { run ->
    ConfirmDialog(
      "Delete this run?", "Its report and the proposals it raised go too.", "Delete",
      onConfirm = {
        deleting = null
        scope.launch { store.deleteRunOverGateway(run.id) }
      },
      onDismiss = { deleting = null },
    )
  }
}
