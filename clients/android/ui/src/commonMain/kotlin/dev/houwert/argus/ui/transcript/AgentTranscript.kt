package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.mcpapps.McpAppLoader
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.StreamingDraft
import dev.houwert.argus.core.stores.hasLoadedTranscript
import dev.houwert.argus.core.stores.loadOlderMessages
import dev.houwert.argus.core.stores.loadQueue
import dev.houwert.argus.core.stores.loadTranscript
import dev.houwert.argus.core.stores.refreshTranscript
import dev.houwert.argus.core.stores.watchAgent
import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.core.teammates.SlackPosts
import dev.houwert.argus.core.teammates.ThreadAnchor
import dev.houwert.argus.core.teammates.ThreadAnchors
import dev.houwert.argus.core.transcript.FileLinks
import dev.houwert.argus.core.transcript.PendingPrompts
import dev.houwert.argus.core.transcript.SimpleTranscript
import dev.houwert.argus.core.transcript.TranscriptItem
import dev.houwert.argus.core.transcript.TranscriptItems
import dev.houwert.argus.core.transcript.TranscriptTime
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteMessageDutyRun
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.util.Activity
import dev.houwert.argus.kit.util.ArtifactLink
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.OnResume
import dev.houwert.argus.ui.components.ReadingColumn
import dev.houwert.argus.ui.components.SectionHeader
import dev.houwert.argus.ui.components.WorkingIndicator
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Work that must outlive the screen: an answer or an unsubscribe sent as the user leaves. */
private val detached = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

private const val BOTTOM_KEY = "transcript-bottom"
private const val OLDER_KEY = "transcript-older"
private const val STREAMING_KEY = "streaming-reply"
private const val DEFAULT_RUNNER = "claude-code"

/**
 * The transcript: structured messages with inline tool calls, permission forms, task lists, queued
 * messages and the working indicator. Live-refreshes off agent events with a poll as a backstop,
 * and loads older history when you scroll to the top.
 *
 * It follows the newest message while you're at the bottom and stays put once you scroll up, with
 * a button back down. Built bottom-up (`reverseLayout`) so a reply growing in place stays pinned.
 */
@Composable
fun AgentTranscript(
  host: HostStore,
  agentKey: String,
  modifier: Modifier = Modifier,
  isLive: Boolean = true,
  messageMenu: MessageMenu? = null,
  openFileLink: ((FileLinks.FileRef) -> Unit)? = null,
  /** The session file links resolve in; set, linked images and videos open in the image viewer. */
  fileSessionId: String? = null,
  onImageViewerAction: (ImageViewerAction) -> Unit = {},
  openArtifact: ((ArtifactLink) -> Unit)? = null,
  onArtifactOpened: () -> Unit = {},
  autoExpandImageReads: Boolean = false,
  onWorkLogOpened: (working: Boolean) -> Unit = {},
  openDutyRun: ((RemoteMessageDutyRun) -> Unit)? = null,
  simple: Boolean = LocalTranscriptSimple.current,
  /** What an empty chat shows in place of "Nothing yet". */
  emptyState: (@Composable () -> Unit)? = null,
  /** A teammate's side threads, slotted into its chat by time as the messages that started them. */
  threadAnchors: List<ThreadAnchor> = emptyList(),
  openThread: ((ThreadAnchor) -> Unit)? = null,
  /** A Slack thread's replies as Slack has them, each right after the reply it was posted from. */
  slackPosts: List<SlackPostRef> = emptyList(),
  slackPostActions: SlackPostActions? = null,
  /** Who the desktop's header lines name for the agent: a teammate's name, "Assistant"; the runner's by default. */
  senderName: String? = null,
  /** Shows the app an MCP tool ships under its call; unset, none shows. */
  mcpApps: McpAppLoader? = null,
  /** Opens the run a follow's Catch up started; unset, its line has no link. */
  openAutomationRun: ((automationId: String, runId: String) -> Unit)? = null,
  /** A message to scroll to once it has loaded (a route's `?message=`); until then the scroll is left alone. */
  scrollToMessage: String? = null,
) {
  key(agentKey) {
    var shownArtifact by remember { mutableStateOf<ArtifactLink?>(null) }
    val latestOpened by rememberUpdatedState(onArtifactOpened)
    val artifacts = openArtifact ?: { link: ArtifactLink ->
      shownArtifact = link
      latestOpened()
    }
    val viewer = remember { ImageViewerState() }
    val openFile = remember(openFileLink, fileSessionId) {
      openFileLink?.let { open ->
        { ref: FileLinks.FileRef -> if (fileSessionId == null || !viewer.presentFile(fileSessionId, ref.path)) open(ref) }
      }
    }
    val expansion = remember { mutableStateMapOf<String, Boolean>() }
    val latestOpenThread by rememberUpdatedState(openThread)
    val anchorsById = remember(threadAnchors) { threadAnchors.associateBy { it.messageId } }
    val postsById = remember(slackPosts) { slackPosts.associateBy { it.messageId } }
    val env = remember(host, messageMenu, openFile, openArtifact, autoExpandImageReads, openDutyRun, anchorsById, openThread != null, postsById, slackPostActions, mcpApps, openAutomationRun) {
      TranscriptEnvironment(
        host, agentKey, openFile, artifacts, messageMenu, autoExpandImageReads, viewer, expansion, detached, openDutyRun,
        threadAnchors = anchorsById,
        openThread = if (openThread != null) { anchor -> latestOpenThread?.invoke(anchor) } else null,
        slackPosts = postsById,
        slackPostActions = slackPostActions,
        mcpApps = mcpApps,
        openAutomationRun = openAutomationRun,
      )
    }
    val statuses by host.statusByAgent.collectAsState()
    val runners by host.runners.collectAsState()
    val runnerId = statuses[agentKey]?.let { it.runnerId ?: DEFAULT_RUNNER }
    val agentName = senderName ?: runners.firstOrNull { it.id == runnerId }?.displayName ?: "Agent"
    val clock = rememberTranscriptClock(agentName)
    CompositionLocalProvider(LocalTranscript provides env, LocalOpenFileLink provides openFile, LocalTranscriptClock provides clock) {
      TranscriptList(host, agentKey, isLive, autoExpandImageReads, onWorkLogOpened, simple, modifier, emptyState, threadAnchors, slackPosts, scrollToMessage)
      ImageViewerOverlay(viewer, host, onImageViewerAction)
      shownArtifact?.let { ArtifactSheet(it) { shownArtifact = null } }
    }

    LaunchedEffect(Unit) {
      host.loadTranscript(agentKey)
      if (!isLive) return@LaunchedEffect
      host.loadQueue(agentKey)
      host.watchAgent(agentKey, true)
      // Subscriptions are fire-and-forget, so an event before the gateway registered ours is lost
      // (the first question, usually). One catch-up fetch closes that window.
      delay(600)
      host.loadTranscript(agentKey)
    }
    DisposableEffect(Unit) {
      onDispose { if (isLive) detached.launch { host.watchAgent(agentKey, false) } }
    }
    val connection by host.connection.collectAsState()
    LiveRefresh(enabled = connection == Transport.State.Ready, interval = 5.seconds) { host.refreshTranscript(agentKey) }
    // Queue changes only arrive over the agent subscription, which a locked phone takes down with the socket.
    OnResume(connected = connection == Transport.State.Ready, enabled = isLive) {
      host.loadQueue(agentKey)
      host.watchAgent(agentKey, true)
    }
  }
}

@Composable
private fun TranscriptList(
  host: HostStore,
  agentKey: String,
  isLive: Boolean,
  hoistImageReads: Boolean,
  onWorkLogOpened: (Boolean) -> Unit,
  simple: Boolean,
  modifier: Modifier,
  emptyState: (@Composable () -> Unit)?,
  threadAnchors: List<ThreadAnchor>,
  slackPosts: List<SlackPostRef>,
  scrollToMessage: String?,
) {
  val theme = ArgusTheme.colors
  val server by host.messagesByAgent.collectAsState()
  val optimistic by host.optimisticByAgent.collectAsState()
  val prompts by host.prompts.collectAsState()
  val answered by host.answered.collectAsState()
  val statuses by host.statusByAgent.collectAsState()
  val pendingTools by host.pendingToolByAgent.collectAsState()
  val tasks by host.tasksByAgent.collectAsState()
  val todos by host.todosByAgent.collectAsState()
  val queued by host.queuedByAgent.collectAsState()
  val sending by host.sendingQueuedByAgent.collectAsState()
  val failed by host.failedByAgent.collectAsState()
  val outbox by host.outboxByAgent.collectAsState()
  val olderCursors by host.prevBeforeByAgent.collectAsState()
  val errors by host.transcriptErrorByAgent.collectAsState()

  val serverMessages = server[agentKey]
  val pendingMessages = optimistic[agentKey]
  val messages = remember(serverMessages, pendingMessages) { serverMessages.orEmpty() + pendingMessages.orEmpty() }
  val hasOlder = agentKey in olderCursors
  // Shown with the anchors; prompts, replies and streaming read the chat's own messages.
  val shownMessages = remember(messages, threadAnchors, slackPosts, hasOlder) {
    SlackPosts.merge(ThreadAnchors.merge(messages, threadAnchors, complete = !hasOlder), slackPosts, complete = !hasOlder)
  }
  // The rows, regrouped only where the messages changed; unchanged rows keep their instances, so they skip.
  val built = remember(hoistImageReads) { TranscriptItems(hoistImageReads) }
  val rows = remember(built, shownMessages) {
    built.update(shownMessages)
    built.items
  }
  val agentState = statuses[agentKey]?.status
  val pending = remember(agentKey, prompts, answered, agentState) {
    PendingSnapshot(agentKey, prompts.keys, answered, agentState)
  }
  val pendingCalls = remember(messages, pending) {
    PendingPrompts.pendingCalls(agentKey, messages, pending.promptKeys, pending.answered, agentState)
  }
  val simpleRows = remember(simple, shownMessages, pending) {
    if (simple) SimpleTranscript.items(shownMessages, agentState == RemoteAgentStatusStatus.running, pending::isPending) else emptyList()
  }
  val hasPendingPermission = remember(messages, pending) { messages.any { m -> m.toolCalls.any(pending::hasPendingCall) } }
  val expandedLogs = remember { mutableStateMapOf<String, Boolean>() }
  val list = rememberLazyListState()
  val scope = rememberCoroutineScope()
  val lastReply = remember(messages) {
    messages.lastOrNull()?.takeIf { it.role == RemoteMessageRole.assistant }?.textBlocks?.lastOrNull()?.trim()
  }
  // Only whether a reply is streaming, so a batch never redraws the list; the row reads the text itself.
  // The finished message can land a frame before the draft's clearing null: it takes over then.
  val streamingFlow = remember(host, agentKey, lastReply) {
    host.draftsByAgent.map { it[agentKey].showsReply(lastReply) }.distinctUntilChanged()
  }
  val streaming by streamingFlow.collectAsState(host.draftsByAgent.value[agentKey].showsReply(lastReply))

  // Days and runs; the desktop counts the reply being written as a message from when it started.
  val env = transcriptEnvironment
  val namesSenders = remember(shownMessages) { TranscriptTime.hasThirdParty(shownMessages) }
  val outerClock = LocalTranscriptClock.current
  val clock = remember(outerClock, namesSenders) { outerClock.copy(namesSenders = namesSenders) }
  val framed = clock.style == TranscriptTimeStyle.Header
  val streamStart = remember(streaming) { if (streaming) System.currentTimeMillis().toDouble() else null }
  val days = remember(simple, rows, simpleRows, env, clock.zone, framed, streamStart) {
    val entries = if (simple) simpleRows.map { it.timelineEntry(env) } else rows.map { it.timelineEntry(env) }
    val streamingEntry = streamStart?.takeIf { framed }?.let { STREAMING_KEY to TranscriptTime.Item.Message(STREAMING_KEY, "agent", it) }
    transcriptDays(entries + listOfNotNull(streamingEntry), clock.zone)
  }
  val dividerTops = remember { DayDividerTops() }
  val userScroll = remember { UserScrollTracker() }

  // Scrolling the transcript by hand means you want to read it, not type.
  val keyboard = LocalSoftwareKeyboardController.current
  val dragged by list.interactionSource.collectIsDraggedAsState()
  LaunchedEffect(dragged) { if (dragged) keyboard?.hide() }

  // Once per navigation, as soon as the message is among the rows. The rows sit last in the list,
  // newest first, with only the older-history sentinel after them.
  var scrolledTo by remember { mutableStateOf<String?>(null) }
  LaunchedEffect(scrollToMessage, rows, simpleRows, hasOlder) {
    val target = scrollToMessage?.takeIf { it != scrolledTo } ?: return@LaunchedEffect
    val position =
      if (simple) simpleRows.indexOfFirst { it is SimpleTranscript.Item.Message && it.message.id == target }
      else rows.indexOfFirst { it.shows(target) }
    if (position < 0) return@LaunchedEffect
    scrolledTo = target
    withFrameNanos {}
    val index = list.layoutInfo.totalItemsCount - (if (hasOlder) 1 else 0) - 1 - position
    if (index >= 0) list.scrollToItem(index)
  }

  val slack = with(LocalDensity.current) { 60.dp.roundToPx() }
  val atBottom by remember { derivedStateOf { list.firstVisibleItemIndex == 0 || (list.firstVisibleItemIndex == 1 && list.firstVisibleItemScrollOffset < slack) } }
  val overflows by remember { derivedStateOf { list.canScrollForward || list.canScrollBackward } }

  CompositionLocalProvider(LocalPending provides pending, LocalTranscriptClock provides clock) {
    Box(modifier.fillMaxSize().clipToBounds().onGloballyPositioned { dividerTops.containerTop = it.positionInRoot().y }) {
      LazyColumn(
        Modifier.fillMaxSize().nestedScroll(userScroll),
        state = list,
        reverseLayout = true,
        // A chat shorter than the pane starts at the top, as a scroll view does.
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Top),
        horizontalAlignment = Alignment.CenterHorizontally,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(ArgusMetrics.space),
      ) {
        // The desktop's messages carry a leading gutter for their hover time; every other row is inset to match.
        val gutter = if (framed) TimeGutter else 0.dp
        val outer = Modifier.widthIn(max = ReadingColumn.MAX_WIDTH.dp + gutter).fillMaxWidth()
        val column = outer.padding(start = gutter)
        // Bottom-up: the anchor, then what's waiting, then the turn's footer, then history newest first.
        item(BOTTOM_KEY) { Spacer(Modifier.height(1.dp)) }
        footer(agentKey, failed[agentKey].orEmpty(), outbox[agentKey].orEmpty(), queued[agentKey].orEmpty(), sending[agentKey].orEmpty(), column)
        if (!simple && pendingCalls.isNotEmpty()) item("prompts") { TranscriptPrompts(pendingCalls, column) }
        todos[agentKey]?.takeIf { !simple && it.isNotEmpty() }?.let { list ->
          item("todos") {
            TaskListView("Todos", list.map { TaskListItem(it.activeForm ?: it.content, dev.houwert.argus.kit.protocol.generated.RemoteTaskStatus(it.status.rawValue)) }, column)
          }
        }
        tasks[agentKey]?.takeIf { !simple && it.isNotEmpty() }?.let { list ->
          item("tasks") { TaskListView("Tasks", list.map { TaskListItem(it.activeForm ?: it.subject, it.status, it.owner) }, column) }
        }
        if (!simple) item("working") {
          val drafts by host.draftsByAgent.collectAsState()
          val thinking = drafts[agentKey]?.takeIf { it.kind == StreamingDraft.Kind.Thinking }?.text
          AgentWorkingIndicator(agentState, pendingTools[agentKey], hasPendingPermission, column, thinking)
        }
        if (streaming) item(STREAMING_KEY) {
          if (framed) {
            DatedRow(days.divider(STREAMING_KEY), dividerTops, column) {
              TimedMessageFrame(clock.agentName.takeIf { clock.namesSenders }, streamStart, days.header(STREAMING_KEY), false, false, outer) {
                StreamingReplyRow(host, agentKey, Modifier)
              }
            }
          } else {
            StreamingReplyRow(host, agentKey, column)
          }
        }
        // Simple: the steps line stands in for the working indicator, the task lists and the prompts at the foot.
        if (simple) items(simpleRows.asReversed(), key = { it.id }, contentType = { it::class }) { row ->
          DatedRow(days.divider(row.id), dividerTops, column) {
            when (row) {
              is SimpleTranscript.Item.Message -> TranscriptMessageView(row.message, outer, days.header(row.id))
              is SimpleTranscript.Item.Steps -> SimpleStepsRow(row.working, row.labels, column)
              is SimpleTranscript.Item.Image -> Box(column) { SimpleScreenshot(row.imageId) }
              is SimpleTranscript.Item.Decision -> SimpleDecision(row, column)
            }
          }
        }
        if (!simple) items(rows.asReversed(), key = { it.id }, contentType = { it::class }) { row ->
          DatedRow(days.divider(row.id), dividerTops, column) { when (row) {
            is TranscriptItem.Message -> TranscriptMessageView(row.message, outer, days.header(row.id))
            is TranscriptItem.Run -> androidx.compose.foundation.layout.Column(column, verticalArrangement = Arrangement.spacedBy(10.dp)) {
              for (message in row.messages) TranscriptMessageView(message)
            }
            is TranscriptItem.Work -> WorkLogRow(
              row.log, expandedLogs[row.log.id] == true, { expandedLogs[row.log.id] = it }, column, onOpen = onWorkLogOpened,
            )
          } }
        }
        if (hasOlder) item(OLDER_KEY) { OlderMessagesSentinel(host, agentKey) }
      }

      if (shownMessages.isEmpty()) {
        val error = errors[agentKey]
        when {
          error != null -> EmptyState(Icon.warning, "Couldn't load this chat", body = error)
          !host.hasLoadedTranscript(agentKey) -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading("Reading chat") }
          emptyState != null -> emptyState()
          else -> EmptyState(
            Icon.agent, "Nothing yet",
            body = if (isLive) "Send this agent a message to get it going." else "This conversation has no saved messages.",
          )
        }
      }

      StickyDay(list, days, dividerTops, userScroll)

      if (overflows && !atBottom) {
        Box(
          Modifier.align(Alignment.BottomEnd).padding(ArgusMetrics.space).size(36.dp).clip(CircleShape)
            .background(theme.accent)
            .argusClickable(rememberInteraction(), shape = CircleShape, label = "Jump to latest") { scope.launch { list.animateScrollToItem(0) } },
          contentAlignment = Alignment.Center,
        ) {
          Icon(Icon.chevronDown, "Jump to latest", Modifier.size(18.dp), tint = theme.onAccent)
        }
      }
    }
  }
}

/** Under the queue because the queue is the computer's record and these are the absence of one. Bottom-up order. */
private fun androidx.compose.foundation.lazy.LazyListScope.footer(
  agentKey: String,
  failed: List<dev.houwert.argus.core.stores.FailedSend>,
  outbox: List<dev.houwert.argus.core.stores.FailedSend>,
  queued: List<dev.houwert.argus.kit.protocol.generated.RemoteQueuedMessage>,
  sending: List<dev.houwert.argus.kit.protocol.generated.RemoteQueuedMessage>,
  column: Modifier,
) {
  if (failed.isNotEmpty()) {
    items(failed.asReversed(), key = { "failed:${it.id}" }) { FailedSendCard(it, column) }
    item("failed-header") { SectionHeader("Not sent", column, count = failed.size) }
  }
  // Written while the computer was out of reach; sent when it's back.
  if (outbox.isNotEmpty()) {
    items(outbox.asReversed(), key = { "outbox:${it.id}" }) { FailedSendCard(it, column, waiting = true) }
    item("outbox-header") { SectionHeader("Waiting for connection", column, count = outbox.size) }
  }
  if (queued.isNotEmpty() || sending.isNotEmpty()) {
    items(sending.asReversed(), key = { "sending:${it.id}" }) { QueuedMessageCard(it, column, sending = true) }
    items(queued.asReversed(), key = { "queued:${it.id}" }) { QueuedMessageCard(it, column) }
    item("queued-header") { SectionHeader("Queued", column, count = queued.size + sending.size) }
  }
}

/** Scrolled into view, it loads older history. */
@Composable
private fun OlderMessagesSentinel(host: HostStore, agentKey: String) {
  var loading by remember { mutableStateOf(false) }
  LaunchedEffect(Unit) {
    loading = true
    host.loadOlderMessages(agentKey)
    loading = false
  }
  Row(
    Modifier.fillMaxWidth().height(28.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (loading) {
      CircularProgressIndicator(Modifier.size(12.dp), color = ArgusTheme.colors.textMuted, strokeWidth = 1.5.dp)
      MutedText("Loading earlier messages")
    }
  }
}

/** What the agent is doing right now; nothing while it's idle or stopped. One whimsical verb per thinking episode. */
@Composable
fun AgentWorkingIndicator(
  status: RemoteAgentStatusStatus?,
  pendingToolName: String?,
  hasPendingPermission: Boolean,
  modifier: Modifier = Modifier,
  thinking: String? = null,
) {
  val description = Activity.derive(status, pendingToolName, null, hasPendingPermission)
  val isThinking = description.text == "Thinking"
  // Re-rolled per episode, not per redraw, or the row flickers.
  val verb = remember(isThinking) { Activity.randomSpinnerVerb() }
  if (description.state == Activity.State.WORKING || description.state == Activity.State.BLOCKED) {
    Column(modifier) {
      WorkingIndicator(if (isThinking) verb else description.text, blocked = description.state == Activity.State.BLOCKED)
      // Under the label, past the dot.
      if (!thinking.isNullOrBlank()) ThinkingTail(thinking, Modifier.padding(start = 15.dp))
    }
  } else {
    // Zero height but present: the lazy list keeps its slot, so appearing doesn't shift the anchor.
    Spacer(modifier.height(0.dp))
  }
}
