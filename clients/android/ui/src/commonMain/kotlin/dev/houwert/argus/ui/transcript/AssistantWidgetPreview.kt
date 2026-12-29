package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.WidgetPreview
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.ui.platform.addToHomeScreenHint
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.widgets.CustomWidgetView
import dev.houwert.argus.ui.widgets.ScaledWidget

/** A widget change's preview on its card: each size it has, the command waiting for a yes, and where it goes on a phone. */
@Composable
internal fun AssistantWidgetPreview(preview: WidgetPreview, undone: Boolean) {
  val theme = ArgusTheme.colors
  Column(Modifier.alpha(if (undone) 0.5f else 1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
      WidgetSize.entries.filter { it in preview.sizes }.forEach { size ->
        ScaledWidget(size, PREVIEW_SCALE) { CustomWidgetView(preview.view, preview.accent, size, status = preview.status, title = preview.title) }
      }
    }
    preview.pendingCommand?.let { command ->
      Text(
        buildAnnotatedString {
          append("Waiting for your approval: ")
          withStyle(SpanStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Medium)) { append(command) }
        },
        color = theme.warning, style = argusFont(12), maxLines = 3,
      )
    }
    if (!undone) addToHomeScreenHint?.let { Text(it, color = theme.textMuted, style = argusFont(12)) }
  }
}

private const val PREVIEW_SCALE = 0.6f
