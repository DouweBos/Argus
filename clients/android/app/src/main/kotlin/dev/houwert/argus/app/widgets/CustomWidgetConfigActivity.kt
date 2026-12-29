package dev.houwert.argus.app.widgets

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.lifecycle.lifecycleScope
import dev.houwert.argus.app.MainActivity
import dev.houwert.argus.core.widgets.WidgetLayout
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.widgets.WidgetLink
import dev.houwert.argus.kit.widgets.WidgetSnapshot
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.TitleBar
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.widgets.CustomWidgetView
import dev.houwert.argus.ui.widgets.ScaledWidget
import dev.houwert.argus.ui.widgets.WidgetFrame
import kotlinx.coroutines.launch

/** Picks which custom widget a placed Argus Custom shows, from every paired computer's, each computer apart. */
class CustomWidgetConfigActivity : ComponentActivity() {
  private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    appWidgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    // Backing out leaves the widget unplaced.
    setResult(Activity.RESULT_CANCELED, result())
    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return finish()
    val snapshot = WidgetStore.load(this)
    setContent {
      ArgusTheme {
        Column(Modifier.fillMaxSize().background(ArgusTheme.colors.bg).safeDrawingPadding()) {
          TitleBar("Pick a widget")
          CustomWidgetPicker(snapshot, onPick = ::pick, onOpenArgus = ::openArgus)
        }
      }
    }
  }

  private fun result() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)

  private fun pick(host: WidgetSnapshot.Host, widget: WidgetSnapshot.Custom) {
    CustomWidgetBindings.bind(this, appWidgetId, CustomWidgetBindings.Binding(host.id, widget.id))
    lifecycleScope.launch {
      runCatching { CustomWidget().update(this@CustomWidgetConfigActivity, GlanceAppWidgetManager(this@CustomWidgetConfigActivity).getGlanceIdBy(appWidgetId)) }
      setResult(Activity.RESULT_OK, result())
      finish()
    }
  }

  private fun openArgus() {
    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(WidgetLink.url("/widgets")), this, MainActivity::class.java))
    finish()
  }
}

@Composable
private fun CustomWidgetPicker(
  snapshot: WidgetSnapshot,
  onPick: (WidgetSnapshot.Host, WidgetSnapshot.Custom) -> Unit,
  onOpenArgus: () -> Unit,
) {
  val hosts = snapshot.hosts.filter { it.customWidgets.isNotEmpty() }
  if (hosts.isEmpty()) {
    EmptyState(Icon.widgets, "No custom widgets yet", body = "Build one in Argus under More › Widgets, from a template or a sentence.") {
      Btn("Open Argus", hugs = true, onClick = onOpenArgus)
    }
    return
  }
  Column(
    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(ArgusMetrics.space),
    verticalArrangement = Arrangement.spacedBy(20.dp),
  ) {
    hosts.forEach { host ->
      ListSection(header = host.name) {
        host.customWidgets.forEach { widget ->
          ListRow(
            widget.title, subtitle = widget.sizes.joinToString(", ") { it.rawValue.replaceFirstChar(Char::uppercase) },
            onClick = { onPick(host, widget) },
            leading = { Thumbnail(widget) },
          )
        }
      }
    }
  }
}

@Composable
private fun Thumbnail(widget: WidgetSnapshot.Custom) {
  val size = WidgetLayout.fit(WidgetSize.small, widget.sizes)
  val full = WidgetFrame.size(size)
  val scale = minOf(76f / full.width.value, 56f / full.height.value)
  Box(Modifier.width(76.dp).height(56.dp), contentAlignment = Alignment.Center) {
    ScaledWidget(size, scale) { CustomWidgetView(widget.view, widget.accent, size, status = widget.status, title = widget.title) }
  }
}
