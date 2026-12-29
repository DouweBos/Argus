package dev.houwert.argus.desktop.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.screens.widgets.WidgetsContent
import dev.houwert.argus.app.screens.widgets.rememberWidgetCompose
import dev.houwert.argus.kit.protocol.generated.WidgetComposeIntent
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/** Settings › Widgets: the computer's custom widgets and the templates, as on the Mac; the building chat opens in the window. */
@Composable
fun WidgetsSettingsPage() {
  val capabilities by LocalAppStore.current.host.capabilities.collectAsState()
  val compose = rememberWidgetCompose()
  Column(Modifier.fillMaxSize()) {
    Row(
      Modifier.fillMaxWidth().padding(start = 24.dp, end = 16.dp, top = 16.dp),
      horizontalArrangement = Arrangement.spacedBy(12.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text("Widgets", color = ArgusTheme.colors.text, style = ArgusTheme.typography.title3)
        Text(
          "Built by the Assistant and refreshed on this computer; place them on your iPhone or Android Home Screen.",
          color = ArgusTheme.colors.textSecondary, style = ArgusTheme.typography.footnote,
        )
      }
      if ("control" in capabilities) {
        Btn("New Widget", small = true, hugs = true, icon = Icon.plus) { compose(WidgetComposeIntent.new, null, null) }
      }
    }
    WidgetsContent(modifier = Modifier.weight(1f))
  }
}
