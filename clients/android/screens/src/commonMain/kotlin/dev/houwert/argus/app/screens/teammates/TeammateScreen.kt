package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.app.screens.session.AgentView
import dev.houwert.argus.core.stores.loadThreads
import dev.houwert.argus.core.stores.archiveThread
import dev.houwert.argus.core.stores.openThread
import dev.houwert.argus.core.stores.resumeThread
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.mainThread
import dev.houwert.argus.core.teammates.sideThreads
import dev.houwert.argus.kit.protocol.generated.OpenedTeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailure
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateFailureBanner
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.TranscriptFooterNote
import kotlinx.coroutines.launch

private const val READ_ONLY_NOTE = "This device can read conversations but not talk to teammates."

/**
 * Talking to a teammate: its one chat, like a DM, over the composer. A Slack, Linear, handoff or
 * earlier conversation is a thread of its own route, opened from the top bar. Opening a
 * conversation wakes its agent, which needs control; a monitor device reads it.
 */
@Composable
fun TeammateScreen(id: String, label: String, threadId: String?) {
  val store = LocalAppStore.current.teammates
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val detailById by store.detailById.collectAsState()
  val summaries by store.teammates.collectAsState()
  val threadsById by store.threadsById.collectAsState()
  val error by store.error.collectAsState()
  var opened by remember { mutableStateOf<OpenedTeammateThread?>(null) }
  var opening by remember { mutableStateOf(false) }
  var openFailed by remember { mutableStateOf(false) }
  var resuming by remember { mutableStateOf(false) }
  var showingThreads by remember { mutableStateOf(false) }
  val teammate = detailById[id]?.teammate ?: summaries.firstOrNull { it.teammate.id == id }?.teammate
  val name = teammate?.name ?: label
  val threads = threadsById[id]
  val main = mainThread(threads.orEmpty())
  val side = sideThreads(threads.orEmpty())
  // The route names a thread other than the chat itself.
  val sideId = threadId?.takeIf { it != main?.id }
  val shownId = opened?.thread?.id ?: sideId ?: main?.id
  val shown = threads?.firstOrNull { it.id == shownId }

  fun open(fresh: Boolean = false) {
    opening = true
    openFailed = false
    scope.launch {
      val result = store.openThread(id, if (fresh) null else sideId, fresh)
      opening = false
      if (result == null) openFailed = opened == null else opened = result
    }
  }

  fun showThread(thread: TeammateThread) {
    showingThreads = false
    if (thread.id == sideId) return
    val route = Route.Teammate(id, name, thread.id)
    // Back from a thread always returns to the chat.
    if (sideId == null) router.push(route) else router.replaceTop(route, 1)
  }

  LaunchedEffect(id) {
    if (store.teammate(id) == null) store.loadDetail(id)
    store.loadThreads(id)
  }
  // A rollover or a fresh start elsewhere moves the chat on.
  val openKey = sideId ?: main?.id
  LaunchedEffect(id, openKey, access.hasControl) {
    if (access.hasControl && (opened == null || opened?.thread?.id != openKey)) open()
  }

  fun resume() {
    val thread = shownId ?: return
    resuming = true
    scope.launch {
      store.resumeThread(id, thread)?.let { opened = it }
      resuming = false
    }
  }
  val onResume: (() -> Unit)? = if (access.hasControl && !resuming) ::resume else null

  // A turn ending is when its failure lands on the thread.
  val statusByAgent by LocalAppStore.current.host.statusByAgent.collectAsState()
  val openAgentStatus = (opened?.agentId ?: shown?.agentId)?.let { statusByAgent[it]?.status }
  LaunchedEffect(openAgentStatus) { if (openAgentStatus != null) store.loadThreads(id) }

  AppScreen(
    name,
    subtitle = if (sideId != null) shown?.let(::threadTitle) else teammate?.let { TeammateText.headerSubtitle(it.handle, it.enabled) },
    actions = {
      ThreadsButton(side.size) { showingThreads = true }
      if (sideId == null && access.hasControl) {
        IconButton({ open(fresh = true) }, enabled = access.ready && !opening) { Icon(Icon.compose, "Start Fresh") }
      }
      PagesMenu(id, name)
    },
  ) {
    val current = opened
    val earlier = side.firstOrNull { it.surface == TeammateThreadSurface.direct }.takeIf { sideId == null }
    Column(Modifier.fillMaxSize()) {
      earlier?.let { EarlierChatBar { showThread(it) } }
      Box(Modifier.weight(1f)) {
        when {
          access.hasControl && current != null -> key(current.agentId) {
            Conversation(current.agentId, name, shown?.failure, onResume, waking = opening) { open() }
          }
          access.hasControl && openFailed -> EmptyState(
            Icon.warning, "Couldn't open the conversation", body = error ?: "The computer didn't answer.",
          ) { Btn("Retry", tone = ButtonTone.Secondary, small = true, icon = Icon.refresh, hugs = true) { open() } }
          access.hasControl -> Loading("Waking $name")
          shown != null -> key(shown.agentId) { ReadOnlyConversation(shown.agentId, name, shown.failure) }
          threads == null -> Loading("Loading conversations")
          else -> EmptyState(Icon.chat, "No conversations", body = "A device with control can start one.")
        }
      }
    }
  }

  if (showingThreads) {
    ThreadsSheet(
      side, sideId, canArchive = access.hasControl,
      onDismiss = { showingThreads = false },
      pick = ::showThread,
    ) { thread ->
      scope.launch {
        // Archiving the thread on screen leaves it.
        if (store.archiveThread(id, thread.id) && thread.id == sideId) {
          showingThreads = false
          router.pop()
        }
      }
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
  ) { agent, label -> router.push(Route.Agent(agent.agentId, label)) }
}

@Composable
private fun ReadOnlyConversation(agentId: String, name: String, failure: TeammateThreadFailure?) {
  val router = LocalRouter.current
  Column(Modifier.fillMaxSize()) {
    AgentView(
      agentId, name, Modifier.weight(1f), stoppedFooter = {},
      aboveFooter = failure?.let { { FailureBanner(it, null) } },
    ) { agent, label -> router.push(Route.Agent(agent.agentId, label)) }
    TranscriptFooterNote(READ_ONLY_NOTE)
  }
}

@Composable
private fun FailureBanner(failure: TeammateThreadFailure, onResume: (() -> Unit)?) {
  TeammateFailureBanner(failure, onResume, Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
}

/** Settings, and the two pages worth reaching straight from the conversation. */
@Composable
private fun PagesMenu(id: String, name: String) {
  val router = LocalRouter.current
  var open by remember { mutableStateOf(false) }
  Box {
    IconButton({ open = true }) { Icon(Icon.ellipsis, "More") }
    DropdownMenu(open, { open = false }, containerColor = ArgusTheme.colors.surface) {
      fun go(route: Route) {
        open = false
        router.push(route)
      }
      MenuItem("Settings", Icon.settings) { go(Route.TeammateSettings(id, name)) }
      MenuItem("Duties", Icon.automations) { go(Route.TeammateDuties(id, name)) }
      MenuItem("Memory", Icon.model) { go(Route.TeammateMemory(id, name)) }
    }
  }
}

@Composable
private fun MenuItem(label: String, icon: ImageVector?, onClick: () -> Unit) {
  DropdownMenuItem(text = { Text(label) }, leadingIcon = icon?.let { { Icon(it, null) } }, onClick = onClick)
}
