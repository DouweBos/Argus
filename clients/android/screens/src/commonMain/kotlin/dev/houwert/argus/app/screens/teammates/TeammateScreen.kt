package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.unit.coerceAtMost
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.core.stores.archiveThread
import dev.houwert.argus.core.stores.loadThreads
import dev.houwert.argus.core.teammates.TeammateText
import dev.houwert.argus.core.teammates.ThreadAnchors
import dev.houwert.argus.core.teammates.mainThread
import dev.houwert.argus.core.teammates.sideThreads
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Wide enough for the thread pane beside the timeline; narrower pushes the thread. */
private val SPLIT_WIDTH = 840.dp
private val PANE_WIDTH = 420.dp
private val MIN_TIMELINE_WIDTH = 380.dp

/**
 * Talking to a teammate: its one conversation, like a DM, with every Slack, Linear and handoff
 * thread in it as the message that started it. The route's thread opens beside the timeline on a
 * wide screen and in its place on a phone. Opening a conversation wakes its agent, which needs
 * control; a monitor device reads it. [messageId] scrolls the route's conversation to that message.
 */
@Composable
fun TeammateScreen(id: String, label: String, threadId: String?, messageId: String? = null) {
  val store = LocalAppStore.current.teammates
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val detailById by store.detailById.collectAsState()
  val summaries by store.teammates.collectAsState()
  val threadsById by store.threadsById.collectAsState()
  val teammate = detailById[id]?.teammate ?: summaries.firstOrNull { it.teammate.id == id }?.teammate
  val name = teammate?.name ?: label
  val threads = threadsById[id]
  val main = mainThread(threads.orEmpty())
  val side = sideThreads(threads.orEmpty())
  // The route names a thread other than the chat itself.
  val sideId = threadId?.takeIf { it != main?.id }
  val sideThread = threads?.firstOrNull { it.id == sideId }
  val anchors = remember(threads) { ThreadAnchors.anchored(threads.orEmpty()) }
  val mainChat = rememberThreadChat(id, null)

  LaunchedEffect(id) {
    if (store.teammate(id) == null) store.loadDetail(id)
    store.loadThreads(id)
  }
  // Viewing the thread marks it read on the host; fetch its anchor's new state once that has landed.
  LaunchedEffect(sideId) {
    if (sideId == null) return@LaunchedEffect
    delay(2.seconds)
    store.loadThreads(id)
  }

  fun showThread(thread: String) {
    if (thread == sideId) return
    val route = Route.Teammate(id, name, thread)
    // Back from a thread always returns to the timeline.
    if (sideId == null) router.push(route) else router.replaceTop(route, 1)
  }

  val archive: (() -> Unit)? = sideId?.takeIf { access.hasControl }?.let { thread ->
    {
      scope.launch { if (store.archiveThread(id, thread)) router.pop() }
    }
  }

  BoxWithConstraints(Modifier.fillMaxSize()) {
    val width = maxWidth
    val split = width >= SPLIT_WIDTH
    val threadOnly = sideId != null && !split
    AppScreen(
      name,
      subtitle = if (threadOnly) sideThread?.let(::threadSubtitle) else teammate?.let { TeammateText.headerSubtitle(it.handle, it.enabled) },
      actions = {
        if (threadOnly) {
          archive?.let { IconButton(it) { Icon(Icon.archive, "Archive thread") } }
        } else if (access.hasControl) {
          IconButton({ mainChat.open(fresh = true) }, enabled = access.ready && !mainChat.opening) { Icon(Icon.compose, "Start Fresh") }
        }
        PagesMenu(id, name)
      },
    ) {
      // Earlier direct chats aren't anchored; the newest stays a tap away.
      val earlier = side.firstOrNull { it.surface == TeammateThreadSurface.direct }
      Row(Modifier.fillMaxSize()) {
        if (!threadOnly) {
          Column(Modifier.weight(1f).fillMaxHeight()) {
            earlier?.let { EarlierChatBar { showThread(it.id) } }
            Box(Modifier.weight(1f)) {
              TeammateThreadChat(
                id, name, mainChat, main, threadAnchors = anchors, openThread = { showThread(it.threadId) }, loaded = threads != null,
                scrollToMessage = messageId.takeIf { sideId == null },
              )
            }
          }
        }
        if (sideId != null) {
          val paneWidth = PANE_WIDTH.coerceAtMost(width - MIN_TIMELINE_WIDTH)
          key(sideId) {
            val chat = rememberThreadChat(id, sideId)
            if (split) {
              ThreadPane(sideThread, onClose = router::pop, onArchive = archive, modifier = Modifier.width(paneWidth)) {
                TeammateThreadChat(id, name, chat, sideThread, loaded = threads != null, scrollToMessage = messageId)
              }
            } else {
              TeammateThreadChat(id, name, chat, sideThread, loaded = threads != null, scrollToMessage = messageId)
            }
          }
        }
      }
    }
  }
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
