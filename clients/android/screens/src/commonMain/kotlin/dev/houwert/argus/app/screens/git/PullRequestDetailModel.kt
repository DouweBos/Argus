package dev.houwert.argus.app.screens.git

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.platform.LocalUriHandler
import dev.houwert.argus.core.routing.PullRequestRouteTab
import dev.houwert.argus.core.pullrequests.PullRequestTimelineFilter
import dev.houwert.argus.core.pullrequests.PullRequestsStore
import dev.houwert.argus.core.pullrequests.RemoteMergeStrategy
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.createSession
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.transcript.LocalOpenEntityLink
import androidx.compose.foundation.ScrollState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Set by Argus for Windows/Linux: two columns from 900dp, the compact chip row below, and Check out in a session. */
val LocalPullRequestDesktop = staticCompositionLocalOf { false }

enum class PullRequestTab(val label: String) {
  Overview("Overview"), Guide("Guide"), Commits("Commits"), Checks("Checks"), Files("Files");

  companion object {
    /** The tab a route's `?tab=` opens on; null for the overview. */
    fun ofRoute(tab: PullRequestRouteTab?): PullRequestTab? = when (tab) {
      PullRequestRouteTab.Checks -> Checks
      PullRequestRouteTab.Commits -> Commits
      PullRequestRouteTab.Files -> Files
      null -> null
    }

    /** What a detail shows; [routeGuide] is null when it has no route of its own (a side panel), else the route owns Guide. */
    fun shown(picked: PullRequestTab, routeGuide: Boolean?): PullRequestTab = when {
      routeGuide == null -> picked
      routeGuide -> Guide
      picked == Guide -> Overview
      else -> picked
    }

    /** Whether picking [tab] moves to the guide route (true) or off it (false); null when the route stays. */
    fun routeChange(tab: PullRequestTab, routeGuide: Boolean?): Boolean? =
      if (routeGuide == null || (tab == Guide) == routeGuide) null else tab == Guide
  }
}

/** The tab picked on the guide route, for the plain route's screen that replaces it to open on. */
internal object PullRequestTabHandoff {
  private val picked = HashMap<String, PullRequestTab>()

  fun put(key: String, tab: PullRequestTab) { picked[key] = tab }

  fun take(key: String): PullRequestTab? = picked.remove(key)
}

/** A lifecycle action waiting on its confirmation, which names the code host. */
sealed interface PullRequestPrompt {
  data object Ready : PullRequestPrompt
  data object Close : PullRequestPrompt
  data object Reopen : PullRequestPrompt
  data object DeleteBranch : PullRequestPrompt
  /** [bypass]: "Bypass rules and merge", past branch protection. */
  data class Merge(val strategy: RemoteMergeStrategy, val bypass: Boolean = false) : PullRequestPrompt
  data object SaveBody : PullRequestPrompt
  data object Comment : PullRequestPrompt
}

/**
 * One pull request screen's state and actions: the tab, the comment filter and draft, the pinned
 * last visit, pending confirmations and where to scroll.
 */
class PullRequestDetailModel(
  val store: PullRequestsStore,
  private val host: HostStore,
  val repo: String,
  val number: Int,
  private val scope: CoroutineScope,
  private val openUrl: (String) -> Unit,
) {
  var tab by mutableStateOf(PullRequestTab.Overview)
  var filter by mutableStateOf(PullRequestTimelineFilter.All)
  var draft by mutableStateOf("")
  var busy by mutableStateOf(false)
  var prompt by mutableStateOf<PullRequestPrompt?>(null)

  /** The description's markdown while it's being edited; null otherwise. */
  var bodyDraft by mutableStateOf<String?>(null)
  var savingBody by mutableStateOf(false)
    private set
  var bodyError by mutableStateOf<String?>(null)
    private set

  /** The `last_visited_at` of this screen's first load, kept for its life so refreshes never move the divider. */
  var pinnedVisit by mutableStateOf<String?>(null)
    private set
  var pinned by mutableStateOf(false)
    private set

  /** Load; the first success pins the last visit and records this one. */
  suspend fun load() {
    val detail = store.loadDetail(repo, number) ?: return
    if (pinned) return
    pinnedVisit = detail.lastVisitedAt
    pinned = true
    store.markVisited(repo, number)
  }

  fun open(url: String) = openUrl(url)

  fun openPullRequest(repo: String, number: Int) = openUrl("argus://pull-requests/$repo/$number")

  fun quote(body: String) {
    val quoted = body.trim().lines().joinToString("\n") { "> $it" }
    draft = if (draft.isBlank()) "$quoted\n\n" else "${draft.trimEnd()}\n\n$quoted\n\n"
  }

  private suspend fun comment() {
    if (store.comment(repo, number, draft.trim())) draft = ""
  }

  fun editBody(detail: RemotePullRequestDetail) {
    bodyDraft = detail.body
    bodyError = null
  }

  fun cancelEditBody() {
    bodyDraft = null
    bodyError = null
  }

  /** After its confirmation: a failure keeps the editor open with the error. */
  private fun saveBody() {
    val body = bodyDraft ?: return
    if (savingBody) return
    savingBody = true
    bodyError = null
    scope.launch {
      try {
        store.editBody(repo, number, body)
        bodyDraft = null
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        bodyError = "Couldn't save the description — ${HostStore.describe(e)}"
      } finally {
        savingBody = false
      }
    }
  }

  fun react(subjectId: String?, content: String, reacted: Boolean) {
    subjectId ?: return
    scope.launch { store.toggleReaction(repo, number, subjectId, content, reacted) }
  }

  fun confirm(prompt: PullRequestPrompt) {
    if (prompt == PullRequestPrompt.SaveBody) return saveBody()
    run { perform(prompt) }
  }

  private suspend fun perform(prompt: PullRequestPrompt) {
    when (prompt) {
      PullRequestPrompt.Ready -> store.markReady(repo, number)
      PullRequestPrompt.Close -> store.close(repo, number)
      PullRequestPrompt.Reopen -> store.reopen(repo, number)
      PullRequestPrompt.DeleteBranch -> store.deleteBranch(repo, number)
      is PullRequestPrompt.Merge -> store.merge(repo, number, prompt.strategy, prompt.bypass)
      PullRequestPrompt.Comment -> comment()
      PullRequestPrompt.SaveBody -> Unit
    }
  }

  /** Start a session on the head branch whose agent merges the base and resolves, and go to it. */
  fun resolveConflicts() = run {
    store.resolveConflicts(repo, number)?.let { openUrl("argus://sessions/$it") }
  }

  fun checkOut(detail: RemotePullRequestDetail) = run {
    val root = detail.repoRoot ?: return@run
    host.createSession(root, detail.headRef, detail.title, useExistingBranch = true)?.let { openUrl("argus://sessions/${it.id}") }
  }

  private fun run(block: suspend () -> Unit) {
    if (busy) return
    busy = true
    scope.launch {
      try {
        block()
      } finally {
        busy = false
      }
    }
  }

  // Scrolling to the Comments header and the New divider.

  private var content: LayoutCoordinates? = null
  private val targets = mutableStateMapOf<String, LayoutCoordinates>()
  var scroll: ScrollState? = null

  fun placeContent(coordinates: LayoutCoordinates) {
    content = coordinates
  }

  fun place(target: String, coordinates: LayoutCoordinates) {
    targets[target] = coordinates
  }

  fun scrollTo(target: String) {
    val root = content ?: return
    val node = targets[target]?.takeIf { it.isAttached } ?: return
    val y = root.localPositionOf(node, Offset.Zero).y.toInt()
    scope.launch { scroll?.animateScrollTo(y.coerceAtLeast(0)) }
  }

  companion object {
    const val COMMENTS = "comments"
    const val NEW = "new"

    /** "GitHub" or "GitLab", as confirmations name it. */
    fun hostName(detail: RemotePullRequestDetail) = PullRequestLabels.host(detail.url)
  }
}

@Composable
fun rememberPullRequestDetailModel(
  store: PullRequestsStore,
  host: HostStore,
  repo: String,
  number: Int,
  initialTab: PullRequestTab = PullRequestTab.Overview,
): PullRequestDetailModel {
  val scope = rememberCoroutineScope()
  val openEntity = LocalOpenEntityLink.current
  val uri = LocalUriHandler.current
  return remember(store, repo, number) {
    PullRequestDetailModel(store, host, repo, number, scope) { url ->
      val link = EntityLink.parse(url)
      // An issue has no screen in Argus: it opens on the code host.
      val external = link?.externalUrl
      when {
        external != null -> runCatching { uri.openUri(external) }
        link != null && openEntity != null -> openEntity(link)
        else -> runCatching { uri.openUri(url) }
      }
    }.apply { tab = initialTab }
  }
}
