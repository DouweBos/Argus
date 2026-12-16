package dev.houwert.argus.ui.gallery

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.loadAssistantChanges
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.AssistantChange
import dev.houwert.argus.kit.protocol.generated.AssistantChangeAction
import dev.houwert.argus.kit.protocol.generated.AssistantChangeCatchUp
import dev.houwert.argus.kit.protocol.generated.AssistantChangeKind
import dev.houwert.argus.kit.protocol.generated.AssistantSettingScope
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.ToolCallCard
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.launch

/**
 * The assistant's change cards: a setting, automations and a teammate, one already undone and a run that can't be;
 * then a teammate's self-change lines, a follow offering Catch up and its catch-up run with a link, and the
 * Assistant's follow whose Catch up already started.
 */
@Composable
internal fun AssistantChangesStory() {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember {
    HostStore(scope).apply {
      setCapabilities(listOf("monitor", "control"))
      attach(AssistantChangesBackend)
      scope.launch { loadAssistantChanges() }
    }
  }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  val callScope = rememberCoroutineScope()
  val env = remember(host) { TranscriptEnvironment(host, "gallery-assistant", scope = callScope, openAutomationRun = { _, _ -> }) }
  CompositionLocalProvider(LocalTranscript provides env) {
    Story("Assistant changes") {
      AssistantChangeFixtures.calls.forEach { ToolCallCard(it) }
    }
  }
}

private object AssistantChangesBackend : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R = when (command) {
    Methods.AssistantChanges -> MethodsTypes.AssistantChangesResult(AssistantChangeFixtures.stored)
    else -> error("Not in the gallery")
  } as R

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit
}

private object AssistantChangeFixtures {
  private fun call(id: String, tool: String, result: String) = RemoteToolCall(
    id, "mcp__argus__$tool", emptyMap(),
    resultBlocks = listOf(RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", result))),
    status = RemoteToolCallStatus.done,
  )

  val calls = listOf(
    call(
      "a1", "update_settings",
      """{"change_id":"c1","kind":"setting","action":"update","scope":"app","subject":null,"undoable":true,
        |"deltas":[{"key":"color_theme","before":"default","after":"ocean"},{"key":"ui_scale","before":1,"after":1.1}]}""".trimMargin(),
    ),
    call(
      "a2", "create_automation",
      """{"change_id":"c2","kind":"automation","action":"create","subject":"Nightly dependency triage across every project","undoable":true,
        |"deltas":[{"key":"schedule","after":"Every day at 02:00"},{"key":"playbook","after":"Triage dependency updates"}]}""".trimMargin(),
    ),
    call(
      "a3", "set_automation_enabled",
      """{"change_id":"c3","kind":"automation","action":"disable","subject":"Weekly changelog","undoable":true,
        |"deltas":[{"key":"enabled","before":true,"after":false}]}""".trimMargin(),
    ),
    call(
      "a4", "run_automation",
      """{"change_id":"c4","kind":"automation","action":"run","subject":"Nightly dependency triage","undoable":false,"deltas":[]}""",
    ),
    call(
      "a5", "add_teammate_job",
      """{"change_id":"c5","kind":"teammate","action":"add_job","subject":"Release captain","undoable":true,
        |"deltas":[{"key":"jobs","after":"Weekly changelog"}]}""".trimMargin(),
    ),
    call(
      "a6", "follow",
      """{"change_id":"c6","kind":"teammate","action":"follow","subject":"Scout","undoable":true,
        |"deltas":[{"key":"following","after":"#checkout-feedback"}],"line":"Now following #checkout-feedback until 29 Dec",
        |"catch_up":{"automation_id":"auto-feedback","follow_ids":["f1"],"run_id":null}}""".trimMargin(),
    ),
    call(
      "a8", "catch_up",
      """{"change_id":"c8","kind":"teammate","action":"run","subject":"Scout","undoable":false,"deltas":[],
        |"line":"Catching up on #checkout-feedback","catch_up":{"automation_id":"auto-feedback","follow_ids":["f1"],"run_id":"run-1"}}""".trimMargin(),
    ),
    call(
      "a9", "follow_for_automation",
      """{"change_id":"c9","kind":"automation","action":"follow","subject":"Checkout feedback","undoable":true,
        |"deltas":[{"key":"following","after":"One-page checkout #1234"}],
        |"catch_up":{"automation_id":"auto-checkout","follow_ids":["f2"],"run_id":null}}""".trimMargin(),
    ),
    call(
      "a7", "unfollow",
      """{"change_id":"c7","kind":"teammate","action":"unfollow","subject":"Scout","undoable":true,
        |"deltas":[{"key":"following","before":"One-page checkout","after":null}],"line":"Stopped following One-page checkout"}""".trimMargin(),
    ),
  )

  private fun stored(
    id: String,
    kind: AssistantChangeKind,
    action: AssistantChangeAction,
    undoable: Boolean = true,
    undone: Boolean = false,
    catchUp: AssistantChangeCatchUp? = null,
  ) = AssistantChange(
    id, kind, action, scope = if (kind == AssistantChangeKind.setting) AssistantSettingScope("app") else null,
    deltas = emptyList(), catchUp = catchUp, undoable = undoable, undone = undone, at = 0.0,
  )

  val stored = listOf(
    stored("c1", AssistantChangeKind.setting, AssistantChangeAction.update),
    stored("c2", AssistantChangeKind.automation, AssistantChangeAction.create),
    stored("c3", AssistantChangeKind.automation, AssistantChangeAction.disable, undone = true),
    stored("c4", AssistantChangeKind.automation, AssistantChangeAction.run, undoable = false),
    stored("c5", AssistantChangeKind.teammate, AssistantChangeAction.addJob),
    stored("c6", AssistantChangeKind.teammate, AssistantChangeAction.follow, catchUp = AssistantChangeCatchUp("auto-feedback", listOf("f1"))),
    stored("c7", AssistantChangeKind.teammate, AssistantChangeAction.unfollow, undone = true),
    stored("c8", AssistantChangeKind.teammate, AssistantChangeAction.run, undoable = false, catchUp = AssistantChangeCatchUp("auto-feedback", listOf("f1"), "run-1")),
    // Tapped: the host's copy has the run, newer than the transcript's.
    stored("c9", AssistantChangeKind.automation, AssistantChangeAction.follow, catchUp = AssistantChangeCatchUp("auto-checkout", listOf("f2"), "run-2")),
  )
}
