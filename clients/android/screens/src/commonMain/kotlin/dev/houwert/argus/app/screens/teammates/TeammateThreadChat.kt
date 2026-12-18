package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.app.screens.session.AgentView
import dev.houwert.argus.core.stores.TeammatesStore
import dev.houwert.argus.core.stores.loadThreads
import dev.houwert.argus.core.stores.openThread
import dev.houwert.argus.core.stores.resumeThread
import dev.houwert.argus.core.stores.deleteSlackPost
import dev.houwert.argus.core.stores.editSlackPost
import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.core.teammates.SlackPosts
import dev.houwert.argus.core.teammates.ThreadAnchor
import dev.houwert.argus.ui.transcript.SlackPostActions
import dev.houwert.argus.kit.protocol.generated.OpenedTeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailure
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateFailureBanner
import dev.houwert.argus.ui.transcript.TranscriptFooterNote
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

private const val READ_ONLY_NOTE = "This device can read conversations but not talk to teammates."

/** Opening one conversation: waking its agent, or starting a fresh one in place of the main chat. */
@Stable
class ThreadChat internal constructor(
  private val store: TeammatesStore,
  private val scope: CoroutineScope,
  private val teammateId: String,
  /** Null for the main chat. */
  private val threadId: String?,
) {
  var opened by mutableStateOf<OpenedTeammateThread?>(null)
    private set
  var opening by mutableStateOf(false)
    private set
  var openFailed by mutableStateOf(false)
    private set
  var resuming by mutableStateOf(false)
    private set

  fun open(fresh: Boolean = false) {
    opening = true
    openFailed = false
    scope.launch {
      val result = store.openThread(teammateId, if (fresh) null else threadId, fresh)
      opening = false
      if (result == null) openFailed = opened == null else opened = result
    }
  }

  fun resume(threadId: String) {
    resuming = true
    scope.launch {
      store.resumeThread(teammateId, threadId)?.let { opened = it }
      resuming = false
    }
  }
}

@Composable
fun rememberThreadChat(teammateId: String, threadId: String?): ThreadChat {
  val store = LocalAppStore.current.teammates
  val scope = rememberCoroutineScope()
  return remember(teammateId, threadId) { ThreadChat(store, scope, teammateId, threadId) }
}

/**
 * One of the teammate's conversations: woken and talked to on a control device, read on a monitor
 * one. [thread] is its listing, which shows it while it wakes.
 */
@Composable
fun TeammateThreadChat(
  teammateId: String,
  name: String,
  chat: ThreadChat,
  thread: TeammateThread?,
  modifier: Modifier = Modifier,
  threadAnchors: List<ThreadAnchor> = emptyList(),
  openThread: ((ThreadAnchor) -> Unit)? = null,
  /** False while the teammate's threads are still being read. */
  loaded: Boolean = true,
  /** A message to scroll to once it has loaded (a route's `?message=`). */
  scrollToMessage: String? = null,
) {
  val store = LocalAppStore.current.teammates
  val access = rememberHostAccess()
  val error by store.error.collectAsState()
  val current = chat.opened
  // A rollover or a fresh start elsewhere moves the chat on.
  LaunchedEffect(teammateId, thread?.id, access.hasControl) {
    if (access.hasControl && (current == null || current.thread.id != thread?.id)) chat.open()
  }
  // A turn ending is when its failure lands on the thread.
  val statusByAgent by LocalAppStore.current.host.statusByAgent.collectAsState()
  val agentId = current?.agentId ?: thread?.agentId
  val status = agentId?.let { statusByAgent[it]?.status }
  LaunchedEffect(status) { if (status != null) store.loadThreads(teammateId) }

  // What the teammate posted to Slack; changing it needs control.
  val slackPosts = remember(thread) { SlackPosts.of(thread) }
  val slackPostActions = remember(teammateId, access.hasControl) {
    if (!access.hasControl) null
    else SlackPostActions(
      edit = { post, text -> store.editSlackPost(teammateId, post, text) },
      delete = { post -> store.deleteSlackPost(teammateId, post) },
    )
  }
  val shownId = current?.thread?.id ?: thread?.id
  val onResume: (() -> Unit)? = if (access.hasControl && !chat.resuming && shownId != null) ({ chat.resume(shownId) }) else null
  val failure = thread?.failure
  Column(modifier.fillMaxSize()) {
    when {
      // The listing's agent shows while it wakes; the opened one takes over.
      access.hasControl && agentId != null -> key(agentId) {
        Conversation(agentId, name, failure, onResume, chat.opening, ThreadExtras(threadAnchors, openThread, slackPosts, slackPostActions, scrollToMessage)) { chat.open() }
      }
      access.hasControl && chat.openFailed -> EmptyState(
        Icon.warning, "Couldn't open the conversation", body = error ?: "The computer didn't answer.",
      ) { Btn("Retry", tone = ButtonTone.Secondary, small = true, icon = Icon.refresh, hugs = true) { chat.open() } }
      access.hasControl -> Loading("Waking $name")
      thread != null -> key(thread.agentId) { ReadOnlyConversation(thread.agentId, name, failure, ThreadExtras(threadAnchors, openThread, slackPosts, null, scrollToMessage)) }
      !loaded -> Loading("Loading conversations")
      else -> EmptyState(Icon.chat, "No conversations", body = "A device with control can start one.")
    }
  }
}

@Composable
private fun Conversation(
  agentId: String,
  name: String,
  failure: TeammateThreadFailure?,
  onResume: (() -> Unit)?,
  waking: Boolean,
  extras: ThreadExtras,
  wake: () -> Unit,
) {
  val router = LocalRouter.current
  AgentView(
    agentId, name,
    aboveFooter = failure?.let { { FailureBanner(it, onResume) } },
    // A teammate's conversation outlives its agent; opening it again resumes it.
    stoppedFooter = {
      TranscriptFooterNote {
        MutedText("$name went to sleep.")
        Btn(if (waking) "Waking" else "Wake it up", icon = Icon.play, busy = waking, enabled = !waking, onClick = wake)
      }
    },
    threadAnchors = extras.anchors,
    openThread = extras.openThread,
    slackPosts = extras.slackPosts,
    slackPostActions = extras.slackPostActions,
    senderName = name,
    scrollToMessage = extras.scrollToMessage,
  ) { agent, label -> router.push(Route.Agent(agent.agentId, label)) }
}

@Composable
private fun ReadOnlyConversation(
  agentId: String,
  name: String,
  failure: TeammateThreadFailure?,
  extras: ThreadExtras,
) {
  val router = LocalRouter.current
  Column(Modifier.fillMaxSize()) {
    AgentView(
      agentId, name, Modifier.weight(1f), stoppedFooter = {},
      aboveFooter = failure?.let { { FailureBanner(it, null) } },
      threadAnchors = extras.anchors,
      openThread = extras.openThread,
      slackPosts = extras.slackPosts,
      senderName = name,
      scrollToMessage = extras.scrollToMessage,
    ) { agent, label -> router.push(Route.Agent(agent.agentId, label)) }
    TranscriptFooterNote(READ_ONLY_NOTE)
  }
}

/** What the conversation shows beside its own messages: thread anchors in the timeline, Slack posts in a thread. */
private class ThreadExtras(
  val anchors: List<ThreadAnchor>,
  val openThread: ((ThreadAnchor) -> Unit)?,
  val slackPosts: List<SlackPostRef>,
  val slackPostActions: SlackPostActions?,
  val scrollToMessage: String?,
)

@Composable
private fun FailureBanner(failure: TeammateThreadFailure, onResume: (() -> Unit)?) {
  TeammateFailureBanner(failure, onResume, Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
}
