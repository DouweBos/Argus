package dev.houwert.argus.app.screens.automations

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalUriHandler
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.automations.SignalFollows
import dev.houwert.argus.core.stores.followAdd
import dev.houwert.argus.core.stores.followCatchUp
import dev.houwert.argus.core.stores.followExtend
import dev.houwert.argus.core.stores.followRemove
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.ui.automations.FollowingActions
import dev.houwert.argus.ui.automations.FollowingContext

/**
 * The Following section's wiring for automation [id]: the owning teammate's handle for its
 * empty state, and, with control, Add, Extend, Catch up, Stop following and Open. [applied] gets the
 * computer's answer to fold into the screen's draft.
 */
@Composable
fun rememberFollowingContext(id: String?, hasControl: Boolean, applied: (RemoteAutomationDetail) -> Unit): FollowingContext? {
  if (id == null) return null
  val app = LocalAppStore.current
  val router = LocalRouter.current
  val uri = LocalUriHandler.current
  val store = app.automations
  val automations by store.automations.collectAsState()
  val teammateDetails by app.teammates.detailById.collectAsState()
  val teammates by app.teammates.teammates.collectAsState()
  val teammateId = automations.firstOrNull { it.id == id }?.teammateId
  val handle = teammateId?.let { tid ->
    teammateDetails[tid]?.teammate?.handle ?: teammates.firstOrNull { it.teammate.id == tid }?.teammate?.handle
  }
  LaunchedEffect(teammateId) { if (teammateId != null && handle == null) app.teammates.loadDetail(teammateId) }
  val onApplied by rememberUpdatedState(applied)

  val actions = remember(id, hasControl) {
    if (!hasControl) return@remember null
    FollowingActions(
      add = { url -> store.followAdd(id, url)?.also { onApplied(it) } != null },
      extend = { followId, endsAt -> store.followExtend(id, followId, endsAt)?.also { onApplied(it) } != null },
      remove = { followId -> store.followRemove(id, followId)?.also { onApplied(it) } != null },
      catchUp = { followId ->
        store.followCatchUp(id, listOf(followId))?.also { router.push(Route.Run(it.id, it.automationName)) } != null
      },
      open = { follow ->
        // In the app where it has a screen, otherwise the browser.
        val pr = SignalFollows.pullRequest(follow)
        val issue = SignalFollows.linearIssue(follow)
        when {
          pr != null -> router.push(Route.PullRequest(pr.first, pr.second, "#${pr.second}"))
          issue != null -> router.push(Route.Issue(issue))
          else -> runCatching { uri.openUri(follow.url) }
        }
      },
    )
  }
  return FollowingContext(handle, actions)
}
