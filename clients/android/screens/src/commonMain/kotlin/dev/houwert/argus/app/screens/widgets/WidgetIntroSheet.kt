package dev.houwert.argus.app.screens.widgets

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.AppSection
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.telemetry.Telemetry
import dev.houwert.argus.app.telemetry.TelemetryEvent
import dev.houwert.argus.app.telemetry.TelemetryEvent.WidgetIntroAction
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.WidgetTemplate
import dev.houwert.argus.kit.storage.PreferenceKey
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.widgets.WidgetIntroContent

/**
 * Shows the custom widgets intro once, over Home, when the phone is paired with control and the computer's
 * templates (its hero) have loaded; never on top of the consent step or the Assistant.
 */
@Composable
fun WidgetIntroGate() {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  var pending by remember { mutableStateOf(app.preferences.bool(PreferenceKey.WIDGET_INTRO_SEEN) != true) }
  if (!pending) return
  val connection by app.host.connection.collectAsState()
  val capabilities by app.host.capabilities.collectAsState()
  val templates by app.widgets.templates.collectAsState()
  val section by router.section.collectAsState()
  val assistantShown by router.assistantShown.collectAsState()
  val control = connection == Transport.State.Ready && "control" in capabilities
  var showing by remember { mutableStateOf(false) }
  LaunchedEffect(control) { if (control && app.widgets.templates.value.isEmpty()) app.widgets.refresh() }
  val ready = control && templates.isNotEmpty() && section == AppSection.Home && !assistantShown && Telemetry.hasAnsweredConsent
  LaunchedEffect(ready) {
    if (!ready || showing) return@LaunchedEffect
    showing = true
    // Once: an app killed with the sheet up doesn't bring it back.
    app.preferences.set(true, PreferenceKey.WIDGET_INTRO_SEEN)
    Telemetry.capture(TelemetryEvent.WidgetIntro(WidgetIntroAction.Shown))
  }
  if (!showing) return
  WidgetIntroSheet(
    templates,
    onBrowse = {
      Telemetry.capture(TelemetryEvent.WidgetIntro(WidgetIntroAction.Browse))
      pending = false
      router.open(Route.Widgets(templates = true), AppSection.Widgets)
    },
    onClose = {
      Telemetry.capture(TelemetryEvent.WidgetIntro(WidgetIntroAction.Dismiss))
      pending = false
    },
  )
}

/** The intro as a rounded bottom sheet; swiping it away is Not now. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WidgetIntroSheet(templates: List<WidgetTemplate>, onBrowse: () -> Unit, onClose: () -> Unit) {
  ModalBottomSheet(
    onDismissRequest = onClose,
    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    containerColor = ArgusTheme.colors.bg,
    contentColor = ArgusTheme.colors.text,
    dragHandle = null,
  ) {
    WidgetIntroContent(templates, onBrowse, onClose, Modifier.verticalScroll(rememberScrollState()).navigationBarsPadding())
  }
}
