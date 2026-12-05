package dev.houwert.argus.ui.mermaid

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.design.ZoomPanImage
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.CodeBlockView
import kotlinx.coroutines.delay

/**
 * A ```mermaid fence, drawn. Pinch or the buttons zoom it, Expand opens it full screen, and Copy
 * Source copies what the agent wrote. Source Mermaid can't draw shows as a code block with
 * Mermaid's error, never an empty box.
 */
@Composable
actual fun MermaidDiagramView(source: String, modifier: Modifier, maxHeightDp: Float) {
  val theme = ArgusTheme.colors
  val palette = remember(theme) { MermaidPalette.of(theme) }
  val context = LocalContext.current
  val preview = LocalInspectionMode.current
  var outcome by remember(source) { mutableStateOf(MermaidRenderer.cached(source, palette)) }
  LaunchedEffect(source, palette) {
    if (preview) return@LaunchedEffect
    MermaidRenderer.attach(context)
    // Keeps the old picture while the other scheme's renders, rather than flashing a spinner.
    outcome = MermaidRenderer.cached(source, palette) ?: MermaidRenderer.render(source, palette)
  }
  when (val shown = outcome) {
    is MermaidRenderer.Outcome.Rendered -> MermaidRendered(source, shown.diagram.png, shown.diagram.heightDp, maxHeightDp, modifier)
    is MermaidRenderer.Outcome.Invalid -> MermaidFailed(source, shown.message, modifier)
    null -> MermaidLoading(source, modifier)
  }
}

@Preview(name = "Mermaid: flowchart, sequence, broken", heightDp = 700)
@Composable
private fun MermaidDiagramPreview() {
  ArgusTheme(dark = true) {
    Column(
      Modifier.background(ArgusTheme.colors.bg).verticalScroll(rememberScrollState()).padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
      MermaidDiagramView("flowchart LR\n  A[Agent] --> B{Tests pass?}\n  B -- yes --> C[Merge]\n  B -- no --> A")
      MermaidDiagramView("sequenceDiagram\n  Phone->>Host: files.read_bytes\n  Host-->>Phone: base64")
      MermaidFailed("flowchart LR\n  A -->", "Parse error on line 2", Modifier)
    }
  }
}
