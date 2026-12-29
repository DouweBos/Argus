package dev.houwert.argus.app.screens.widgets

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.screens.inbox.TopBarScaffold
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.WidgetComposeIntent
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.ListSection
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.SectionHeader
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.widgets.CustomWidgetRow
import dev.houwert.argus.ui.widgets.WidgetRowActions
import dev.houwert.argus.ui.widgets.WidgetTemplateGrid
import dev.houwert.argus.ui.widgets.rememberWidgetNow
import kotlinx.coroutines.launch

/** `/widgets`: this computer's custom widgets, then templates to start one from; New widget in the top bar. */
@Composable
fun WidgetsScreen(widgetId: String? = null, templates: Boolean = false) {
  val app = LocalAppStore.current
  val capabilities by app.host.capabilities.collectAsState()
  val compose = rememberWidgetCompose()
  TopBarScaffold(
    "Widgets", onRefresh = { app.widgets.refresh() },
    actions = { if ("control" in capabilities) IconBtn(Icon.plus, "New widget", tint = ArgusTheme.colors.accent) { compose(WidgetComposeIntent.new, null, null) } },
  ) {
    WidgetsContent(widgetId, templates)
  }
}

/** Opens the Assistant with a building prompt and shows its chat, outliving the screen that asked. */
@Composable
fun rememberWidgetCompose(): (WidgetComposeIntent, String?, String?) -> Unit {
  val app = LocalAppStore.current
  val router = LocalRouter.current
  return { intent, templateId, widgetId ->
    app.scope.launch { if (app.widgets.compose(intent, templateId, widgetId) != null) router.showAssistant() }
  }
}

/**
 * The Widgets screen's body, shared by the phone's screen and the desktop's Settings › Widgets: Your widgets
 * (marking [widgetId]'s row), then Templates, scrolled to when [templates]. Without control, only the widgets.
 */
@Composable
fun WidgetsContent(widgetId: String? = null, templates: Boolean = false, modifier: Modifier = Modifier) {
  val app = LocalAppStore.current
  val store = app.widgets
  val scope = rememberCoroutineScope()
  val connection by app.host.connection.collectAsState()
  val capabilities by app.host.capabilities.collectAsState()
  val hasControl = "control" in capabilities
  val widgets by store.widgets.collectAsState()
  val starts by store.templates.collectAsState()
  val loaded by store.loaded.collectAsState()
  val error by store.error.collectAsState()
  val busy by store.busy.collectAsState()
  val now = rememberWidgetNow()
  val compose = rememberWidgetCompose()
  val list = rememberLazyListState()

  LaunchedEffect(connection) { if (connection == Transport.State.Ready) store.refresh() }
  // Items before the widgets: the banner (when shown) and the header.
  val widgetsStart = (if (error != null) 1 else 0) + 1
  val templatesIndex = widgetsStart + 1
  LaunchedEffect(templates, widgetId, loaded, starts.isNotEmpty()) {
    if (!loaded) return@LaunchedEffect
    when {
      templates && starts.isNotEmpty() -> list.animateScrollToItem(templatesIndex)
      widgetId != null -> list.animateScrollToItem(widgetsStart)
    }
  }

  Box(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
    LazyColumn(
      Modifier.widthIn(max = ArgusMetrics.maxReadingWidth).fillMaxWidth(),
      state = list,
      contentPadding = PaddingValues(ArgusMetrics.space),
    ) {
      error?.let { message -> item("error") { Banner(message, tone = Tone.Danger, onDismiss = store::clearError) } }
      item("mine-header") { SectionHeader("Your widgets", Modifier.padding(bottom = 6.dp)) }
      item("mine") {
        when {
          !loaded -> Loading("Reading widgets")
          widgets.isEmpty() -> ListSection {
            Text(
              "Pick a template or describe one", Modifier.fillMaxWidth().padding(16.dp),
              color = ArgusTheme.colors.textSecondary, style = ArgusTheme.typography.body,
            )
          }
          else -> ListSection {
            widgets.forEach { widget ->
              val actions = if (!hasControl) WidgetRowActions() else WidgetRowActions(
                onEdit = { compose(WidgetComposeIntent.edit, null, widget.id) },
                onFix = { compose(WidgetComposeIntent.fix, null, widget.id) },
                onRefresh = { scope.launch { store.refreshWidget(widget.id) } },
                onDelete = { scope.launch { store.delete(widget.id) } },
              )
              CustomWidgetRow(widget, now, actions, highlighted = widget.id == widgetId, busy = widget.id in busy)
            }
          }
        }
      }
      if (hasControl && starts.isNotEmpty()) {
        item("templates") {
          Box(Modifier.padding(top = 20.dp)) {
            Column {
              SectionHeader("Templates", Modifier.padding(bottom = 6.dp))
              WidgetTemplateGrid(starts) { template -> compose(WidgetComposeIntent.template, template.id, null) }
            }
          }
        }
      }
    }
  }
}
