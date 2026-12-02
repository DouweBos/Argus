package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.AppScreen
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.app.screens.home.PressableRow
import dev.houwert.argus.ui.automations.AutomationText
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.LoadPhaseBox
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateRow
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/**
 * The connected computer's teammates: named agents that own automations and share one memory.
 * The Teammates tab's root; automations no teammate owns sit in one row beneath them.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TeammatesScreen() {
  val store = LocalAppStore.current.teammates
  val automationsStore = LocalAppStore.current.automations
  val router = LocalRouter.current
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val teammates by store.teammates.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  val allAutomations by automationsStore.automations.collectAsState()
  val automationsLoaded by automationsStore.loaded.collectAsState()
  val background = remember(allAutomations) { allAutomations.filter { it.teammateId == null } }
  var refreshing by rememberSaveable { mutableStateOf(false) }

  LiveRefresh(enabled = access.ready) {
    store.refresh()
    automationsStore.refresh()
  }

  AppScreen(
    "Teammates",
    actions = {
      IconButton({ router.push(Route.UpcomingRuns) }) { Icon(Icon.clock, "Upcoming") }
      if (access.hasControl) IconButton({ router.push(Route.TeammateGallery) }) { Icon(Icon.plus, "New Teammate") }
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
      Modifier.fillMaxSize(),
    ) {
      // Never empty or failed: Background automations stays reachable, even from a computer too old for teammates.
      LoadPhaseBox(
        loaded, null, false, Modifier.fillMaxSize(),
        loadingLabel = "Reading teammates", failedTitle = "Teammates unavailable",
        onRetry = { scope.launch { store.refresh() } },
        empty = {},
      ) {
        LazyColumn(
          Modifier.fillMaxSize(),
          contentPadding = PaddingValues(ArgusMetrics.space),
          verticalArrangement = Arrangement.spacedBy(20.dp),
          horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          error?.let { message ->
            item { Banner(message, Modifier.widthIn(max = ArgusMetrics.maxReadingWidth), tone = Tone.Danger, onDismiss = store::clearError) }
          }
          if (teammates.isEmpty()) {
            item(key = "empty") {
              val body = "A teammate is a named agent you can talk to, with its own memory and duties."
              EmptyState(Icon.person, "No teammates", body = if (access.hasControl) "$body Use + to start one." else body)
            }
          } else item(key = "teammates") {
            ListSection(Modifier.widthIn(max = ArgusMetrics.maxReadingWidth)) {
              for (summary in teammates) {
                val teammate = summary.teammate
                PressableRow(
                  "Open ${teammate.name}",
                  onClick = { router.push(Route.Teammate(teammate.id, teammate.name)) },
                  menu = { dismiss ->
                    DropdownMenuItem(
                      { Text("Settings") }, { dismiss(); router.push(Route.TeammateSettings(teammate.id, teammate.name)) },
                      leadingIcon = { Icon(Icon.settings, null) },
                    )
                    // Paused stops its duties and surfaces; talking to it directly still works.
                    if (access.hasControl) {
                      DropdownMenuItem(
                        { Text(if (teammate.enabled) "Pause" else "Resume") },
                        { dismiss(); scope.launch { store.setEnabled(teammate.id, !teammate.enabled) } },
                        enabled = access.ready, leadingIcon = { Icon(if (teammate.enabled) Icon.stop else Icon.play, null) },
                      )
                    }
                  },
                ) { TeammateRow(summary) }
              }
            }
          }
          item(key = "background") {
            ListSection(Modifier.widthIn(max = ArgusMetrics.maxReadingWidth)) {
              ListRow(
                "Background automations", icon = Icon.automations,
                subtitle = if (automationsLoaded) AutomationText.backgroundSummary(background) else null,
                onClick = { router.push(Route.Automations) },
              )
            }
          }
        }
      }
    }
  }
}
