package dev.houwert.argus.desktop.shell

import dev.houwert.argus.app.screens.git.LocalPullRequestChecksUsed
import dev.houwert.argus.app.screens.git.LocalPullRequestDesktop
import dev.houwert.argus.app.screens.session.LocalChatExporter
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.palette.CommandPalette
import dev.houwert.argus.desktop.project.ProjectSettingsSheet
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.LocalTeammateThreadOpened
import dev.houwert.argus.app.screens.teammates.LocalTeammatesNowOpened
import dev.houwert.argus.ui.transcript.LocalTranscriptTimeStyle
import dev.houwert.argus.ui.transcript.TranscriptTimeStyle
import dev.houwert.argus.ui.transcript.LocalCiWatchCard
import dev.houwert.argus.ui.transcript.LocalOpenEntityLink
import dev.houwert.argus.ui.transcript.LocalMentionableTeammates
import dev.houwert.argus.ui.teammates.rememberMentionableTeammates
import dev.houwert.argus.ui.transcript.LocalReferenceCardOpened
import dev.houwert.argus.ui.transcript.LocalReferenceCards
import dev.houwert.argus.app.screens.references.rememberCiWatchCard
import dev.houwert.argus.app.screens.references.rememberEntityLinkOpener
import dev.houwert.argus.app.screens.references.rememberReferenceCardResolver
import dev.houwert.argus.core.routing.ArgusRoute

/** The three panels: workspace sidebar, the route's center, and the session's runtime panel. */
@Composable
fun MainShell(model: DesktopModel, status: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  val route by model.route.collectAsState()
  val states by model.panels.states.collectAsState()
  val newSession by model.newSession.collectAsState()
  var sidebarWidth by remember { mutableFloatStateOf(SIDEBAR_IDEAL) }
  val panel = states[PanelModel.key(route.sessionId)] ?: PanelState()
  var panelWidth by remember(route.sessionId) { mutableFloatStateOf(panel.width ?: PanelModel.IDEAL_WIDTH) }

  CompositionLocalProvider(
    LocalAppStore provides model.app,
    LocalRouter provides model.router,
    LocalPullRequestDesktop provides true,
    LocalTeammateThreadOpened provides { DesktopTelemetry.capture(DesktopTelemetryEvent.TeammateThreadOpened(it.rawValue)) },
    LocalTeammatesNowOpened provides { DesktopTelemetry.capture(DesktopTelemetryEvent.TeammatesNowOpened(it.wire)) },
    LocalPullRequestChecksUsed provides { action, surface ->
      DesktopTelemetry.capture(DesktopTelemetryEvent.PullRequestChecksUsed(action.wire, surface.wire))
    },
    LocalOpenEntityLink provides rememberEntityLinkOpener(model.app) { link ->
      ArgusRoute.parse(link.path)?.let {
        DesktopTelemetry.capture(DesktopTelemetryEvent.EntityLinkOpened(link.kind.wire))
        model.navigate(it)
      }
    },
    LocalReferenceCards provides rememberReferenceCardResolver(model.app),
    LocalMentionableTeammates provides rememberMentionableTeammates(model.app.teammates),
    LocalCiWatchCard provides rememberCiWatchCard(model.app),
    LocalReferenceCardOpened provides { DesktopTelemetry.capture(DesktopTelemetryEvent.ReferenceCardOpened(it.wire)) },
    // Header lines and hover times, as on the Mac; phones keep the time under each bubble.
    LocalTranscriptTimeStyle provides TranscriptTimeStyle.Header,
    LocalChatExporter provides remember { desktopChatExporter() },
  ) {
    Column(Modifier.fillMaxSize().background(theme.bg)) {
      BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
        val total = maxWidth.value
        // The sidebar, then the panel, give way to keep the center readable.
        val showsSidebar = total >= sidebarWidth + CENTER_MIN
        val showsPanel = panel.open && total - (if (showsSidebar) sidebarWidth else 0f) >= CENTER_MIN + PanelModel.MIN_WIDTH
        val panelRoom = (total - (if (showsSidebar) sidebarWidth else 0f) - CENTER_MIN).coerceAtLeast(PanelModel.MIN_WIDTH)
        Row(Modifier.fillMaxSize()) {
          if (showsSidebar) {
            Sidebar(model, Modifier.width(sidebarWidth.dp).fillMaxHeight())
            SplitHandle({ sidebarWidth = (sidebarWidth + it).coerceIn(SIDEBAR_MIN, SIDEBAR_MAX) })
          }
          CenterPanel(model, route, Modifier.weight(1f).fillMaxHeight())
          if (showsPanel) {
            SplitHandle(
              { panelWidth = (panelWidth - it).coerceIn(PanelModel.MIN_WIDTH, PanelModel.MAX_WIDTH) },
              onDragStopped = { model.panels.setWidth(route.sessionId, panelWidth) },
            )
            RuntimePanel(model, route, Modifier.width(panelWidth.coerceAtMost(panelRoom).dp).fillMaxHeight())
          }
        }
      }
      status()
    }
    newSession?.let { repo -> NewSessionDialog(repo.ifEmpty { null }) { model.newSession.value = null } }
    if (model.paletteShown.collectAsState().value) {
      CommandPalette(model, onRun = {}) { model.paletteShown.value = false }
    }
    model.projectSettings.collectAsState().value?.let { repo ->
      ProjectSettingsSheet(model.host, repo, saved = { changed, personal ->
        DesktopTelemetry.capture(DesktopTelemetryEvent.ProjectSettingsSaved(DesktopTelemetryEvent.countBucket(changed), personal))
      }) { model.projectSettings.value = null }
    }
  }
}

private const val SIDEBAR_MIN = 220f
private const val SIDEBAR_IDEAL = 272f
private const val SIDEBAR_MAX = 380f
private const val CENTER_MIN = 420f
