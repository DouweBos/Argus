package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.loadAgentStatus
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.AgentTranscript
import dev.houwert.argus.ui.transcript.LocalStickyDayAlwaysShown
import dev.houwert.argus.ui.transcript.LocalTranscriptTimeStyle
import dev.houwert.argus.ui.transcript.TranscriptTimeStyle
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.launch

private const val DAYS_AGENT = "gallery-days-agent"
private const val DAYS_GUEST_AGENT = "gallery-days-guest-agent"

/** A chat spanning last year, earlier this year, yesterday and today: day dividers, runs and the sticky day. */
@Composable
internal fun TranscriptDaysStories() {
  Story("Transcript days (phone)") { DaysTranscript(TranscriptTimeStyle.Bubble) }
  Story("Transcript days (desktop)") { DaysTranscript(TranscriptTimeStyle.Header) }
  Story("Transcript days with a guest (desktop)") { DaysTranscript(TranscriptTimeStyle.Header, guest = true) }
}

@Composable
private fun DaysTranscript(style: TranscriptTimeStyle, guest: Boolean = false) {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember {
    HostStore(scope).apply {
      setCapabilities(listOf("monitor", "control"))
      attach(DaysBackend(guest))
      scope.launch { loadAgentStatus(if (guest) DAYS_GUEST_AGENT else DAYS_AGENT) }
    }
  }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  // A still screenshot never scrolls, so the sticky day would never show.
  CompositionLocalProvider(LocalTranscriptTimeStyle provides style, LocalStickyDayAlwaysShown provides true) {
    Box(
      Modifier.fillMaxWidth().height(520.dp)
        .border(0.5.dp, ArgusTheme.colors.border, RoundedCornerShape(ArgusMetrics.radius)),
    ) {
      AgentTranscript(host, if (guest) DAYS_GUEST_AGENT else DAYS_AGENT, Modifier.fillMaxWidth(), isLive = false, senderName = "Claude Code")
    }
  }
}

private class DaysBackend(private val guest: Boolean) : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R = when (command) {
    Methods.AgentsTranscript -> MethodsTypes.AgentsTranscriptResult(messages = if (guest) DaysFixture.withGuest else DaysFixture.messages)
    Methods.AgentsQueueList -> MethodsTypes.AgentsQueueListResult(emptyList())
    Methods.AgentsStatus -> MethodsTypes.AgentsStatusResult(
      RemoteAgentStatus(if (guest) DAYS_GUEST_AGENT else DAYS_AGENT, "gallery-session", status = RemoteAgentStatusStatus.idle, title = "Release notes"),
    )
    else -> error("Not in the gallery")
  } as R

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit
}

private object DaysFixture {
  private val today = LocalDate.now()

  private fun at(day: LocalDate, hour: Int, minute: Int): Double =
    day.atTime(LocalTime.of(hour, minute)).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli().toDouble()

  private fun user(id: String, text: String, ts: Double) = RemoteMessage(id, RemoteMessageRole.user, listOf(text), emptyList(), timestamp = ts)
  private fun agent(id: String, text: String, ts: Double) = RemoteMessage(id, RemoteMessageRole.assistant, listOf(text), emptyList(), timestamp = ts)

  private val lastYear = today.minusYears(1).withMonth(10).withDayOfMonth(22)
  private val earlier = today.minusDays(9)
  private val yesterday = today.minusDays(1)

  val messages = listOf(
    user("d1", "Draft the release notes for the theme picker.", at(lastYear, 9, 12)),
    agent("d2", "Here's a first pass: three short lines, present tense.", at(lastYear, 9, 14)),
    user("d3", "Can you add the Android entry too?", at(earlier, 14, 2)),
    agent("d4", "Added. Android gets its own line under Appearance.", at(earlier, 14, 4)),
    // 3 minutes later: continues the run.
    agent("d5", "I also dropped the internal file names from the iPhone entry.", at(earlier, 14, 7)),
    // 8 minutes later: a new run.
    agent("d6", "The changeset check passes now.", at(earlier, 14, 15)),
    user("d7", "Ship it tomorrow morning.", at(yesterday, 22, 40)),
    agent("d8", "Will do. I'll open the pull request first thing.", at(yesterday, 22, 41)),
    agent("d9", "The pull request is open and the checks are green.", at(today, 8, 3)),
    user("d10", "Thanks, merging.", at(today, 8, 5)),
  )

  /** A guest wrote in: the desktop's header lines name their senders. */
  val withGuest = messages + listOf(
    user("d11", "Can you link the notes in the Slack post too?", at(today, 8, 20)).copy(author = "Sam Rivera"),
    agent("d12", "Linked, Sam.", at(today, 8, 21)),
  )
}
