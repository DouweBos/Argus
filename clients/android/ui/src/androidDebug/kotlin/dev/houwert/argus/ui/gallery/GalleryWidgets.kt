package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.loadAssistantChanges
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.AssistantChange
import dev.houwert.argus.kit.protocol.generated.AssistantChangeAction
import dev.houwert.argus.kit.protocol.generated.AssistantChangeKind
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import dev.houwert.argus.kit.protocol.generated.WidgetPreview
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.ToolCallCard
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import dev.houwert.argus.ui.widgets.CustomWidgetRow
import dev.houwert.argus.ui.widgets.CustomWidgetView
import dev.houwert.argus.ui.widgets.ProvideWidgetNow
import dev.houwert.argus.ui.widgets.RemovedWidgetView
import dev.houwert.argus.ui.widgets.WidgetIntroContent
import dev.houwert.argus.ui.widgets.WidgetRowActions
import dev.houwert.argus.ui.widgets.WidgetTemplateGrid
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.launch

/** Which part of the Widgets page shows; `story` picks one, the page shows them all otherwise. */
val WIDGET_STORIES = listOf("templates", "states", "rows", "intro", "change-card")

/**
 * Custom widgets: every template at each size it has, the states a placed widget can be in, the Widgets
 * screen's rows and template grid, the intro sheet and the Assistant's change card with a preview.
 */
@Composable
internal fun WidgetsGalleryPage(story: String?) {
  ProvideWidgetNow(WidgetFixtures.NOW) {
    if (story == null || story == "templates") TemplatesStory()
    if (story == null || story == "states") StatesStory()
    if (story == null || story == "rows") RowsStory()
    if (story == null || story == "intro") Story("Intro sheet") { WidgetIntroContent(WidgetFixtures.templates, onBrowse = {}, onClose = {}) }
    if (story == null || story == "change-card") WidgetChangeCardStory()
  }
}

@Composable
private fun TemplatesStory() {
  WidgetFixtures.templates.forEach { template ->
    Story("${template.title} (${template.sourceLabel})") {
      Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        WidgetSize.entries.filter { it in template.sizes }.forEach { size -> CustomWidgetView(template.view, template.accent, size) }
      }
    }
  }
}

@Composable
private fun StatesStory() {
  val failed = WidgetFixtures.widgets.first { it.status == WidgetStatus.failed }
  val waiting = WidgetFixtures.widgets.first { it.status == WidgetStatus.needsApproval }
  val never = WidgetFixtures.widgets.first { it.status == WidgetStatus.never }
  val ok = WidgetFixtures.widgets.first()
  Story("States") {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
      Labelled("Refresh failed") { CustomWidgetView(failed.view, failed.accent, WidgetSize.small, status = failed.status) }
      Labelled("Waiting for approval") { CustomWidgetView(null, waiting.accent, WidgetSize.small, status = waiting.status, title = waiting.title) }
      Labelled("Not refreshed yet") { CustomWidgetView(null, never.accent, WidgetSize.small, status = never.status, title = never.title) }
      Labelled("Offline over an hour") { CustomWidgetView(ok.view, ok.accent, WidgetSize.small, stale = true) }
      Labelled("Removed") { RemovedWidgetView(WidgetSize.small) }
    }
  }
}

@Composable
private fun Labelled(label: String, content: @Composable () -> Unit) {
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    content()
    Text(label, color = ArgusTheme.colors.textSecondary, style = argusFont(12))
  }
}

@Composable
private fun RowsStory() {
  val actions = WidgetRowActions(onEdit = {}, onFix = {}, onRefresh = {}, onDelete = {})
  Story("Your widgets") {
    ListSection {
      WidgetFixtures.widgets.forEach { widget ->
        CustomWidgetRow(widget, WidgetFixtures.NOW, actions, highlighted = widget.id == "w-release")
      }
    }
  }
  Story("Templates") { WidgetTemplateGrid(WidgetFixtures.templates.take(4)) {} }
}

@Composable
private fun WidgetChangeCardStory() {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember {
    HostStore(scope).apply {
      setCapabilities(listOf("monitor", "control"))
      attach(WidgetChangesBackend)
      scope.launch { loadAssistantChanges() }
    }
  }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  val callScope = rememberCoroutineScope()
  val env = remember(host) { TranscriptEnvironment(host, "gallery-widgets", scope = callScope) }
  CompositionLocalProvider(LocalTranscript provides env) {
    Story("Change card") { WidgetChangeFixtures.calls.forEach { ToolCallCard(it) } }
  }
}

private object WidgetChangesBackend : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R = when (command) {
    Methods.AssistantChanges -> MethodsTypes.AssistantChangesResult(WidgetChangeFixtures.stored)
    else -> error("Not in the gallery")
  } as R

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit
}

private object WidgetChangeFixtures {
  private fun call(id: String, tool: String, result: String) = RemoteToolCall(
    id, "mcp__argus__$tool", emptyMap(),
    resultBlocks = listOf(RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", result))),
    status = RemoteToolCallStatus.done,
  )

  val calls = listOf(
    call(
      "w1", "create_widget",
      """{"change_id":"wc1","kind":"widget","action":"create","subject":"PRs to review","undoable":true,
        |"deltas":[{"key":"source","after":"gh pr list --search review-requested:@me (in argus)"},{"key":"refresh","after":"Every 15 min"},
        |{"key":"sizes","after":"Small, Medium, Large"}]}""".trimMargin(),
    ),
    call(
      "w2", "update_widget",
      """{"change_id":"wc2","kind":"widget","action":"update","subject":"On-call","undoable":true,
        |"deltas":[{"key":"source","before":"Fixed values","after":"./scripts/oncall.sh (in argus)"}]}""".trimMargin(),
    ),
  )

  private fun preview(id: String, template: String, status: WidgetStatus, pending: String? = null): WidgetPreview {
    val start = WidgetFixtures.template(template)
    return WidgetPreview(id, start.title, start.accent, start.sizes, start.view.takeIf { pending == null }, status, pending)
  }

  val stored = listOf(
    AssistantChange(
      "wc1", AssistantChangeKind.widget, AssistantChangeAction.create, deltas = emptyList(),
      widget = preview("w-prs", "prs-to-review", WidgetStatus.ok), undoable = true, undone = false, at = 0.0,
    ),
    AssistantChange(
      "wc2", AssistantChangeKind.widget, AssistantChangeAction.update, deltas = emptyList(),
      widget = preview("w-oncall", "on-call", WidgetStatus.needsApproval, pending = "./scripts/oncall.sh --json"),
      undoable = true, undone = false, at = 0.0,
    ),
  )
}
