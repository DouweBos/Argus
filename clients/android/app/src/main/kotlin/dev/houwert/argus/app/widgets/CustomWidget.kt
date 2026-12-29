package dev.houwert.argus.app.widgets

import android.content.Context
import android.content.res.Configuration
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import dev.houwert.argus.core.widgets.WidgetLayout
import dev.houwert.argus.kit.protocol.generated.WidgetAccent
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.widgets.WidgetLink
import dev.houwert.argus.kit.widgets.WidgetSnapshot

/** Argus Custom: one of the user's custom widgets, picked when placed, from any paired computer. */
class CustomWidget : GlanceAppWidget() {
  override val sizeMode = SizeMode.Responsive(setOf(SMALL, MEDIUM, LARGE))

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val appWidgetId = GlanceAppWidgetManager(context).getAppWidgetId(id)
    val snapshots = WidgetStore.flow(context)
    val bindings = CustomWidgetBindings.flow(context)
    provideContent {
      val snapshot by snapshots.collectAsState()
      val bound by bindings.collectAsState()
      CustomContent(snapshot, bound[appWidgetId])
    }
  }

  companion object {
    val SMALL = DpSize(110.dp, 110.dp)
    val MEDIUM = DpSize(250.dp, 110.dp)
    val LARGE = DpSize(250.dp, 250.dp)

    /** The size [current] has room for. */
    fun size(current: DpSize): WidgetSize = when {
      current.width >= MEDIUM.width && current.height >= LARGE.height -> WidgetSize.large
      current.width >= MEDIUM.width -> WidgetSize.medium
      else -> WidgetSize.small
    }
  }
}

class CustomWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = CustomWidget()

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    super.onDeleted(context, appWidgetIds)
    appWidgetIds.forEach { CustomWidgetBindings.remove(context, it) }
  }
}

@Composable
private fun CustomContent(snapshot: WidgetSnapshot, binding: CustomWidgetBindings.Binding?) {
  val context = LocalContext.current
  val dark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
  val now = System.currentTimeMillis()
  val placed = binding?.let { snapshot.placed(it.hostId, it.widgetId) }
  val found = placed as? WidgetSnapshot.Placed.Found
  val accent = found?.widget?.accent ?: WidgetAccent.graphite
  val size = WidgetLayout.fit(CustomWidget.size(LocalSize.current), found?.widget?.sizes.orEmpty())
  val ink = GlanceInk(accent, size, now, WidgetLayout.isStale(found?.host?.updatedAt, now), dark)
  val tap = found?.widget?.url ?: WidgetLink.url("/widgets")
  Box(
    GlanceModifier.fillMaxSize().background(ink.background).cornerRadius(22.dp).padding(14.dp).clickable(openUrl(context, tap)),
    contentAlignment = if (found != null) Alignment.TopStart else Alignment.Center,
  ) {
    when (placed) {
      is WidgetSnapshot.Placed.Found -> GlanceWidgetFace(placed.widget.view, placed.widget.status, placed.widget.title, ink)
      WidgetSnapshot.Placed.Removed -> Message("Widget removed", ink)
      WidgetSnapshot.Placed.Unknown -> Message("Open Argus to sync", ink)
      null -> Message("Long-press to pick a widget", ink)
    }
  }
}

@Composable
private fun Message(text: String, ink: GlanceInk) {
  Text(text, style = TextStyle(color = ink.secondary, fontSize = 13.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center))
}
