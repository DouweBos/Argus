package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.AppSection
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.core.teammates.NowPart
import dev.houwert.argus.core.teammates.TeammatesOverview
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.BackgroundAutomationsSection
import dev.houwert.argus.ui.teammates.TeammatesNowStrip
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** Reports a Now strip part being opened; the app and the desktop each send their own event. */
val LocalTeammatesNowOpened = staticCompositionLocalOf<((NowPart.Kind) -> Unit)?> { null }

private val MAX_WIDTH = TeammatesOverview.MAX_WIDTH_DP.dp
private val GAP = TeammatesOverview.GAP_DP.dp

/**
 * The team page (`spec/composites/teammates-list.md`): what each teammate is doing, last said and
 * runs next, then the background automations no teammate runs. On the window canvas.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TeammatesScreen() {
  val store = LocalAppStore.current.teammates
  val automationsStore = LocalAppStore.current.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val nowOpened = LocalTeammatesNowOpened.current
  val teammates by store.teammates.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  val allAutomations by automationsStore.automations.collectAsState()
  val runs by automationsStore.runs.collectAsState()
  val background = remember(allAutomations) { TeammatesOverview.background(allAutomations) }
  val lastRuns = remember(runs) { runs.groupBy { it.automationId }.mapValues { it.value.first().status } }
  val parts = remember(teammates, allAutomations) { TeammatesOverview.nowParts(teammates, allAutomations) }
  var refreshing by rememberSaveable { mutableStateOf(false) }

  LiveRefresh(enabled = access.ready) {
    store.refresh()
    automationsStore.refresh()
  }

  val newTeammate = { router.push(Route.TeammateGallery) }
  val showBackground = { router.push(Route.Automations) }
  fun openNow(part: NowPart) {
    nowOpened?.invoke(part.kind)
    when (part.kind) {
      NowPart.Kind.Working -> TeammatesOverview.firstWorking(teammates)?.teammate?.let { router.push(Route.Teammate(it.id, it.name)) }
      NowPart.Kind.Reports -> router.show(AppSection.Inbox)
      NowPart.Kind.Upcoming -> router.push(Route.UpcomingRuns)
    }
  }

  AppScreen(
    "Teammates",
    actions = {
      IconButton({ router.push(Route.UpcomingRuns) }) { Icon(Icon.clock, "Upcoming") }
      if (access.hasControl) IconButton(newTeammate) { Icon(Icon.plus, "New Teammate") }
    },
  ) {
    PullToRefreshBox(
      refreshing,
      onRefresh = {
        refreshing = true
        scope.launch {
          store.refresh()
          automationsStore.refresh()
          refreshing = false
        }
      },
      Modifier.fillMaxSize().background(ArgusTheme.colors.bg),
    ) {
      val empty = teammates.isEmpty()
      when {
        empty && !loaded -> Loading("Reading teammates", Modifier.fillMaxSize().align(Alignment.Center))
        empty && error != null ->
          EmptyState(Icon.warning, "Teammates unavailable", body = error, selectable = true) {
            Btn("Try Again", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icon.refresh) {
              scope.launch { store.refresh() }
            }
          }
        empty && background.isEmpty() ->
          EmptyState(
            Icon.person, "No teammates yet",
            body = "A teammate is a named agent you can talk to, with its own memory and duties.",
          ) {
            if (access.hasControl) Btn("New Teammate", small = true, hugs = true, icon = Icon.plus, onClick = newTeammate)
            Btn("Background Automations", tone = ButtonTone.Secondary, small = true, hugs = true, onClick = showBackground)
          }
        else -> BoxWithConstraints(Modifier.fillMaxSize()) {
          val wide = maxWidth.value >= TeammatesOverview.WIDE_DP
          val columns = TeammatesOverview.columns(maxWidth.value, (minOf(maxWidth, MAX_WIDTH) - ArgusMetrics.space * 2).value)
          LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(ArgusMetrics.space),
            verticalArrangement = Arrangement.spacedBy(GAP),
            horizontalAlignment = Alignment.CenterHorizontally,
          ) {
            val column = Modifier.widthIn(max = MAX_WIDTH).fillMaxWidth()
            error?.let { message ->
              item(key = "error") { Banner(message, column, tone = Tone.Danger, onDismiss = store::clearError) }
            }
            if (parts.isNotEmpty() && !empty) {
              item(key = "now") { TeammatesNowStrip(parts, wide, column, ::openNow) }
            }
            if (empty) {
              item(key = "first") { FirstTeammatePrompt(access.hasControl, column, newTeammate) }
            } else {
              items(teammates.chunked(columns), key = { row -> row.joinToString { it.teammate.id } }) { row ->
                TeammateCardRow(row, columns, allAutomations, column, GAP)
              }
            }
            if (background.isNotEmpty()) {
              item(key = "background") {
                BackgroundAutomationsSection(
                  background, { lastRuns[it.id] }, column.padding(top = 8.dp),
                  onShowAll = showBackground,
                  onOpen = { router.push(Route.Automation(it.id, it.name)) },
                )
              }
            }
          }
        }
      }
    }
  }
}
