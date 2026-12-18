package dev.houwert.argus.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.Text
import android.app.Activity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.navigation.AppSection
import dev.houwert.argus.app.navigation.Router
import dev.houwert.argus.app.screens.session.sessionNav
import dev.houwert.argus.app.navigation.TabHost
import dev.houwert.argus.app.screens.account.AccountRemovedNotice
import dev.houwert.argus.app.screens.assistant.AssistantSheet
import dev.houwert.argus.app.screens.account.JoinRequestPrompt
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.ui.components.ProvideProjectIcons
import dev.houwert.argus.ui.transcript.LocalMessageSourceOpened
import dev.houwert.argus.ui.transcript.LocalCiWatchCard
import dev.houwert.argus.ui.transcript.LocalOpenEntityLink
import dev.houwert.argus.ui.transcript.LocalMentionableTeammates
import dev.houwert.argus.ui.teammates.rememberMentionableTeammates
import dev.houwert.argus.ui.transcript.LocalReferenceCardOpened
import dev.houwert.argus.ui.transcript.LocalReferenceCards
import dev.houwert.argus.app.screens.references.rememberCiWatchCard
import dev.houwert.argus.app.screens.references.rememberEntityLinkOpener
import dev.houwert.argus.app.screens.references.rememberReferenceCardResolver
import dev.houwert.argus.app.platform.LaunchRouter
import androidx.compose.ui.platform.LocalContext
import dev.houwert.argus.ui.transcript.LocalTeammateThreadOpened
import dev.houwert.argus.app.screens.teammates.LocalTeammatesNowOpened
import dev.houwert.argus.app.screens.git.LocalPullRequestChecksUsed
import dev.houwert.argus.app.screens.session.LocalChatExporter
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.kit.net.Transport
import kotlinx.coroutines.delay


/** The app shell: one tab bar, a stack per tab, the connection pill and the error toast over it. */
@Composable
fun ArgusRoot(app: AppStore) {
  val router = remember { Router() }
  dev.houwert.argus.app.platform.LaunchAttach(router)
  val themePreference by app.prefs.theme.collectAsState()
  val colorTheme by app.prefs.colorTheme.collectAsState()
  val launches = (LocalContext.current.applicationContext as ArgusApplication).platform.launches
  ArgusTheme(preference = themePreference, colorTheme = colorTheme) {
    SystemBarsFollowTheme(ArgusTheme.colors.isDark)
    CompositionLocalProvider(
      LocalAppStore provides app,
      LocalRouter provides router,
      LocalMessageSourceOpened provides { Telemetry.capture(TelemetryEvent.MessageSourceOpened(it)) },
      LocalTeammateThreadOpened provides { Telemetry.capture(TelemetryEvent.TeammateThreadOpened(it.rawValue)) },
      LocalTeammatesNowOpened provides { Telemetry.capture(TelemetryEvent.TeammatesNowOpened(it.wire)) },
      LocalPullRequestChecksUsed provides { action, surface -> Telemetry.capture(TelemetryEvent.PullRequestChecksUsed(action, surface)) },
      LocalOpenEntityLink provides rememberEntityLinkOpener(app) { launches.openAssistantRoute(it.path, LaunchRouter.Source.Chat) },
      LocalReferenceCards provides rememberReferenceCardResolver(app),
      LocalMentionableTeammates provides rememberMentionableTeammates(app.teammates),
      LocalCiWatchCard provides rememberCiWatchCard(app),
      LocalReferenceCardOpened provides { Telemetry.capture(TelemetryEvent.ReferenceCardOpened(it.wire)) },
      LocalChatExporter provides dev.houwert.argus.app.platform.rememberAndroidChatExporter(),
    ) { ProvideProjectIcons(app.host) {
      val section by router.section.collectAsState()
      val tabs = rememberSaveableStateHolder()
      Scaffold(
        bottomBar = {
          val chats by router.sessionNav.chatsShown.collectAsState()
          // Unread teammate reports badge the Teammates tab.
          val unreadTeammates by app.teammates.unread.collectAsState(emptyList())
          if (chats == 0) NavigationBar {
            AppSection.tabs.forEach { tab ->
              NavigationBarItem(
                selected = tab == section,
                onClick = { router.selectTab(tab) },
                icon = { TabIcon(tab, if (tab == AppSection.Teammates) unreadTeammates.size else 0) },
                label = { Text(tab.title) },
              )
            }
          }
        },
      ) { padding ->
        // Every screen sits above the keyboard (edge to edge, adjustResize does nothing); the
        // consumed bars keep it from counting the tab bar twice.
        Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding()) {
          // Each tab keeps its stack while another is showing.
          tabs.SaveableStateProvider(section.name) { TabHost(section, router) }
          ConnectionPill(app, Modifier.align(Alignment.TopCenter))
          AccountRemovedNotice(Modifier.align(Alignment.TopCenter))
          JoinRequestPrompt(app.account)
          ErrorToast(app, Modifier.align(Alignment.BottomCenter))
          dev.houwert.argus.app.telemetry.TelemetryConsentGate()
          dev.houwert.argus.app.screens.widgets.WidgetIntroGate()
        }
        val assistantShown by router.assistantShown.collectAsState()
        if (assistantShown) AssistantSheet { router.showAssistant(false) }
      }
    } }
  }
}

@Composable
private fun TabIcon(tab: AppSection, badge: Int) {
  if (badge <= 0) return Icon(tab.icon, contentDescription = null)
  val theme = ArgusTheme.colors
  BadgedBox(
    badge = {
      Badge(Modifier.semantics { contentDescription = "$badge unread" }, containerColor = theme.accent, contentColor = theme.onAccent) { Text("$badge") }
    },
  ) { Icon(tab.icon, contentDescription = null) }
}

/** Quiet status while reconnecting or showing what was saved; it retries on its own. */
@Composable
private fun ConnectionPill(app: AppStore, modifier: Modifier) {
  val identity by app.identity.collectAsState()
  val connection by app.host.connection.collectAsState()
  val savedAsOf by app.host.savedAsOf.collectAsState()
  if (identity == null || (connection != Transport.State.Offline && savedAsOf == null)) return
  val label = if (savedAsOf != null) "Saved copy" else "Reconnecting"
  Snackbar(modifier.padding(8.dp).semantics { contentDescription = "$label to ${identity?.label}" }) { Text(label) }
}

/** Every failed request sets `lastError`; without this the app just appears to ignore the tap. */
@Composable
private fun ErrorToast(app: AppStore, modifier: Modifier) {
  val error by app.host.lastError.collectAsState()
  val connection by app.host.connection.collectAsState()
  val message = error ?: return
  if (connection == Transport.State.Offline) return
  LaunchedEffect(message) {
    delay(6_000)
    app.host.clearError()
  }
  Snackbar(modifier.padding(12.dp)) { Text(message) }
}

/** The status and navigation bar icons follow the app's scheme, which may differ from the system's. */
@Composable
private fun SystemBarsFollowTheme(dark: Boolean) {
  val view = LocalView.current
  if (view.isInEditMode) return
  SideEffect {
    val window = (view.context as? Activity)?.window ?: return@SideEffect
    WindowCompat.getInsetsController(window, view).apply {
      isAppearanceLightStatusBars = !dark
      isAppearanceLightNavigationBars = !dark
    }
  }
}
