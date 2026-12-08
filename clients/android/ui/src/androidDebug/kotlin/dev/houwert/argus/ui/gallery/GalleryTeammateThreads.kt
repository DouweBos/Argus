package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.teammates.SlackPosts
import dev.houwert.argus.core.teammates.ThreadAnchors
import dev.houwert.argus.kit.protocol.generated.TeammateSlackPost
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.SlackPostActions
import dev.houwert.argus.ui.transcript.SlackPostMessage
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.rememberCoroutineScope
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadAnchor
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.AgentTranscript
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/** A teammate's one conversation with its Slack and Linear threads slotted in as the messages that started them. */
@Composable
internal fun TeammateThreadsStories() {
  Story("Front desk timeline") { Timeline(emptyList(), ThreadFixtures.frontDesk) }
  Story("Timeline with Slack and Linear") { Timeline(ThreadFixtures.chat, ThreadFixtures.mixed) }
  Story("Slack thread with posted replies") { SlackThread() }
  Story("Slack post being edited") { EditingSlackPost() }
}

private val galleryPostActions = SlackPostActions(edit = { _, _ -> null }, delete = { null })

/** A Slack thread's pane: the people who asked, the teammate's replies, and what it posted to Slack (one edited). */
@Composable
private fun SlackThread() {
  val host = rememberTimelineHost(ThreadFixtures.slackThread)
  Box(
    Modifier.fillMaxWidth().height(620.dp)
      .border(0.5.dp, ArgusTheme.colors.border, RoundedCornerShape(ArgusMetrics.radius)),
  ) {
    AgentTranscript(
      host, ThreadFixtures.AGENT, Modifier.fillMaxWidth(),
      slackPosts = SlackPosts.of(ThreadFixtures.slackThreadListing), slackPostActions = galleryPostActions,
    )
  }
}

@Composable
private fun EditingSlackPost() {
  val host = rememberTimelineHost(emptyList())
  val scope = rememberCoroutineScope()
  val env = remember(host) { TranscriptEnvironment(host, ThreadFixtures.AGENT, scope = scope, slackPostActions = galleryPostActions) }
  CompositionLocalProvider(LocalTranscript provides env) {
    SlackPostMessage(SlackPosts.of(ThreadFixtures.slackThreadListing).last(), startEditing = true)
  }
}

@Composable
private fun rememberTimelineHost(messages: List<RemoteMessage>): HostStore {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember {
    HostStore(scope).apply {
      setCapabilities(listOf("monitor", "control"))
      attach(TimelineBackend(messages))
    }
  }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  return host
}

@Composable
private fun Timeline(messages: List<RemoteMessage>, threads: List<TeammateThread>) {
  val host = rememberTimelineHost(messages)
  val anchors = remember(threads) { ThreadAnchors.anchored(threads) }
  Box(
    Modifier.fillMaxWidth().height(560.dp)
      .border(0.5.dp, ArgusTheme.colors.border, RoundedCornerShape(ArgusMetrics.radius)),
  ) {
    AgentTranscript(host, ThreadFixtures.AGENT, Modifier.fillMaxWidth(), threadAnchors = anchors, openThread = {})
  }
}

private class TimelineBackend(private val messages: List<RemoteMessage>) : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R = when (command) {
    Methods.AgentsTranscript -> MethodsTypes.AgentsTranscriptResult(messages = messages)
    Methods.AgentsQueueList -> MethodsTypes.AgentsQueueListResult(emptyList())
    Methods.AgentsStatus -> MethodsTypes.AgentsStatusResult(
      RemoteAgentStatus(ThreadFixtures.AGENT, "gallery-session", status = RemoteAgentStatusStatus.idle, title = "Front desk"),
    )
    else -> error("Not in the gallery")
  } as R

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit
}

private object ThreadFixtures {
  const val AGENT = "gallery-teammate"
  private val NOW = System.currentTimeMillis().toDouble()
  private fun ago(minutes: Number) = NOW - minutes.toDouble() * 60_000.0

  private fun thread(
    id: String,
    surface: TeammateThreadSurface,
    text: String,
    author: String,
    at: Double,
    replies: Long,
    lastAt: Double?,
    unread: Boolean = false,
  ) = TeammateThread(
    id, "front-desk", surface, text.take(40), "agent-$id", at, lastAt ?: at, lastMessageAt = lastAt, archived = false,
    anchor = TeammateThreadAnchor(text, author = author, authorUrl = "https://example.slack.com/archives/C1/p1", at = at),
    replyCount = replies, unread = unread,
  )

  val frontDesk = listOf(
    thread("s1", TeammateThreadSurface.slack, "Is staging down? The login page spins forever.", "Maya Chen", ago(180), 4, ago(150)),
    thread("s2", TeammateThreadSurface.slack, "Who owns the billing export job? It failed again last night.", "Tom Reyes", ago(95), 2, ago(60)),
    thread("s3", TeammateThreadSurface.slack, "Can someone review the onboarding copy PR before Friday?", "Priya Natarajan", ago(12), 1, ago(2), unread = true),
    thread("s4", TeammateThreadSurface.slack, "Quick one: where do the release notes live now?", "Sam Okafor", ago(1), 0, null),
  )

  val mixed = listOf(
    thread("l1", TeammateThreadSurface.linear, "ENG-412: the settings toggle doesn't persist after a restart.", "Jordan Lee", ago(70), 3, ago(40)),
    thread("s5", TeammateThreadSurface.slack, "Can you check why the nightly build is red?", "Maya Chen", ago(25), 5, ago(4), unread = true),
  )

  val slackThreadListing = TeammateThread(
    "s1", "front-desk", TeammateThreadSurface.slack, "Is staging down?", "agent-s1", ago(180), ago(150), lastMessageAt = ago(150), archived = false,
    slackPosts = listOf(
      TeammateSlackPost("1712.1", "Looking now. The login page waits on the auth service, which restarted at 9:02.", ago(178)),
      TeammateSlackPost("1712.2", "Staging is back. The auth service ran out of memory; I raised its limit to 1 GB and opened ENG-431 to find the leak.", ago(160), editedAt = ago(155)),
    ),
  )

  val slackThread = listOf(
    RemoteMessage(
      "q1", RemoteMessageRole.user, listOf("Is staging down? The login page spins forever."), emptyList(),
      author = "Maya Chen", timestamp = ago(180),
    ),
    RemoteMessage("r1", RemoteMessageRole.assistant, listOf("Looking now. The login page waits on the auth service, which restarted at 9:02."), emptyList(), timestamp = ago(178.5)),
    RemoteMessage("q2", RemoteMessageRole.user, listOf("Any idea why it restarted?"), emptyList(), author = "Maya Chen", timestamp = ago(170)),
    RemoteMessage(
      "r2", RemoteMessageRole.assistant,
      listOf("Staging is back. The auth service ran out of memory; I raised its limit to 1 GB and opened ENG-431 to find the leak."),
      emptyList(), timestamp = ago(160.5),
    ),
  )

  val chat = listOf(
    RemoteMessage("m1", RemoteMessageRole.user, listOf("Morning. Anything I should know before standup?"), emptyList(), timestamp = ago(90)),
    RemoteMessage(
      "m2", RemoteMessageRole.assistant,
      listOf("Two things: the settings toggle issue came in from Linear, and the billing export failed overnight. I'm on the first."),
      emptyList(), timestamp = ago(89),
    ),
    RemoteMessage("m3", RemoteMessageRole.user, listOf("Thanks, keep me posted."), emptyList(), timestamp = ago(10)),
  )
}
