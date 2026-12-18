package dev.houwert.argus.app.screens.session

import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.core.teammates.ThreadAnchor
import dev.houwert.argus.ui.transcript.SlackPostActions
import dev.houwert.argus.core.stores.MessageForkTarget
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.app.telemetry.Telemetry
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.mcpapps.McpAppLoader
import dev.houwert.argus.core.stores.loadAgentStatus
import dev.houwert.argus.core.stores.mcpApp
import dev.houwert.argus.core.stores.loadRunners
import dev.houwert.argus.core.stores.reportViewing
import dev.houwert.argus.core.stores.stopViewing
import dev.houwert.argus.core.stores.supportsTranscriptFork
import dev.houwert.argus.core.transcript.copyText
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.composer.ChatInputView
import dev.houwert.argus.ui.composer.asComposerHost
import dev.houwert.argus.ui.composer.rememberComposerModel
import dev.houwert.argus.ui.composer.reply
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.AgentTranscript
import dev.houwert.argus.ui.transcript.MessageEditSheet
import dev.houwert.argus.ui.transcript.MessageForkSheet
import dev.houwert.argus.ui.transcript.MessageMenu
import dev.houwert.argus.ui.transcript.MessageMenuAction
import dev.houwert.argus.ui.transcript.TranscriptFooterNote
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The edit or fork sheet a message's menu opened. */
private data class MessageSheet(val message: RemoteMessage, val fork: Boolean)

/**
 * One agent's transcript and the input that drives it: the body of a session
 * screen's tab. The screen around it owns the title and top bar. [stoppedFooter]
 * replaces the resume offer once the agent is gone.
 */
@Composable
fun AgentView(
  agentId: String,
  label: String,
  modifier: Modifier = Modifier,
  stoppedFooter: (@Composable () -> Unit)? = null,
  /** Between the transcript and the composer or footer, e.g. why a turn stopped. */
  aboveFooter: (@Composable () -> Unit)? = null,
  /** Start New Agent's agent, in place of this one; opened like any other when null. */
  replace: ((RemoteAgentStatus) -> Unit)? = null,
  /** A teammate's side threads, shown in its chat as the messages that started them. */
  threadAnchors: List<ThreadAnchor> = emptyList(),
  openThread: ((ThreadAnchor) -> Unit)? = null,
  /** A Slack thread's replies as posted there, and how to change them. */
  slackPosts: List<SlackPostRef> = emptyList(),
  slackPostActions: SlackPostActions? = null,
  /** Who the transcript's header lines name for the agent (a teammate's name); the runner's otherwise. */
  senderName: String? = null,
  /** A message to scroll to once it has loaded. */
  scrollToMessage: String? = null,
  open: (RemoteAgentStatus, String) -> Unit,
) {
  val host = LocalAppStore.current.host
  val router = LocalRouter.current
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val clipboard = LocalClipboardManager.current
  val statusByAgent by host.statusByAgent.collectAsState()
  val gone by host.goneAgents.collectAsState()
  val capabilities by host.capabilities.collectAsState()
  val runners by host.runners.collectAsState()
  val sessionId = statusByAgent[agentId]?.sessionId
  val isGone = agentId in gone || host.isGone(agentId)
  val hasControl = "control" in capabilities
  var sheet by remember { mutableStateOf<MessageSheet?>(null) }
  val mcpApps = remember(host, sessionId) { sessionId?.let { sid -> McpAppLoader(scope) { tool -> host.mcpApp(sid, tool) } } }

  LaunchedEffect(agentId) {
    host.loadRunners()
    // Always asked: a cached status can belong to an agent that has since been shut down.
    host.loadAgentStatus(agentId)
  }
  // The computer keeps a warm agent in the session on screen, so the next start there is instant.
  DisposableEffect(sessionId, hasControl) {
    var token: Int? = null
    val job = if (hasControl && sessionId != null) scope.launch { token = host.reportViewing(sessionId) } else null
    onDispose {
      job?.cancel()
      token?.let { scope.launch { withContext(NonCancellable) { host.stopViewing(it) } } }
    }
  }

  val canChange = hasControl && !isGone && runners.let { host.supportsTranscriptFork(agentId) }
  // Hoisted so a message's Reply can quote into it; a fresh one per agent drops the quote on a switch.
  val composer = if (hasControl) {
    val composerHost = remember(host) { host.asComposerHost() }
    rememberComposerModel(composerHost, agentId, sessionId, preferences = LocalAppStore.current.preferences, onAffordance = ::captureComposerInput)
  } else {
    null
  }
  val canReply = composer != null && !isGone
  val menu = remember(canChange, canReply, composer) {
    MessageMenu(canChange, canReply) { action, message ->
      when (action) {
        MessageMenuAction.Copy -> message.copyText?.let {
          clipboard.setText(AnnotatedString(it))
          captureMessageAction(TelemetryEvent.MessageAction.Copy, message, true)
        }
        MessageMenuAction.Reply -> composer?.reply(message)
        MessageMenuAction.Edit -> sheet = MessageSheet(message, fork = false)
        MessageMenuAction.Fork -> sheet = MessageSheet(message, fork = true)
      }
    }
  }

  Column(modifier.fillMaxSize().background(theme.bg)) {
    AgentTranscript(
      host = host,
      agentKey = agentId,
      modifier = Modifier.weight(1f),
      isLive = !isGone,
      messageMenu = menu,
      // File paths in the transcript open the viewer; reading needs control.
      onArtifactOpened = { Telemetry.capture(TelemetryEvent.ArtifactOpened(TelemetryEvent.ArtifactSource.Chat)) },
      onWorkLogOpened = { Telemetry.capture(TelemetryEvent.TranscriptWorkLogOpened(it)) },
      openFileLink = sessionId?.takeIf { hasControl }?.let { sid -> { ref -> router.push(Route.File(sid, ref.path, ref.line, "chat_link")) } },
      // Linked images and videos open in the image viewer instead.
      fileSessionId = sessionId,
      onImageViewerAction = { action ->
        when (action) {
          dev.houwert.argus.ui.transcript.ImageViewerAction.Share -> TelemetryEvent.ImageViewerAction.Share
          dev.houwert.argus.ui.transcript.ImageViewerAction.OpenFile -> TelemetryEvent.ImageViewerAction.OpenFile
          dev.houwert.argus.ui.transcript.ImageViewerAction.Save -> null
        }?.let { Telemetry.capture(TelemetryEvent.ImageViewerUsed(it)) }
      },
      openDutyRun = { run -> router.push(Route.Run(run.runId, run.automationName)) },
      openAutomationRun = { _, runId -> router.push(Route.Run(runId, "Run")) },
      threadAnchors = threadAnchors,
      openThread = openThread,
      slackPosts = slackPosts,
      slackPostActions = slackPostActions,
      senderName = senderName,
      mcpApps = mcpApps,
      scrollToMessage = scrollToMessage,
    )
    aboveFooter?.invoke()
    when {
      isGone && stoppedFooter != null -> stoppedFooter()
      // Nothing to resume from: the computer never said how it ran.
      isGone && statusByAgent[agentId] == null -> TranscriptFooterNote("This agent has stopped, so it can't take new messages.")
      composer != null -> {
        composer.isGone = isGone
        ChatInputView(
          composer,
          onOpenContinuedAgent = { open(it, Labels.agentName(it)) },
          onReplacedAgent = replace ?: { open(it, Labels.agentName(it)) },
        )
      }
      isGone -> TranscriptFooterNote("This agent has stopped, so it can't take new messages.")
    }
  }

  sheet?.let { current ->
    if (current.fork) {
      MessageForkSheet(host, agentId, current.message, onDismiss = { sheet = null }) { forked, target ->
        val action = if (target == MessageForkTarget.Session) TelemetryEvent.MessageAction.ForkSession else TelemetryEvent.MessageAction.ForkAgent
        captureMessageAction(action, current.message, forked != null)
        forked?.let { open(it.agent, Labels.agentName(it.agent)) }
      }
    } else {
      MessageEditSheet(host, agentId, current.message, onDismiss = { sheet = null }) { success ->
        captureMessageAction(TelemetryEvent.MessageAction.Edit, current.message, success)
      }
    }
  }
}
