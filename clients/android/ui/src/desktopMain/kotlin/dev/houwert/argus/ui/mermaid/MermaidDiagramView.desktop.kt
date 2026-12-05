package dev.houwert.argus.ui.mermaid

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.theme.ArgusTheme

/** Drawn in an off-screen Chromium page; source Mermaid can't draw shows with Mermaid's error. */
@Composable
actual fun MermaidDiagramView(source: String, modifier: Modifier, maxHeightDp: Float) {
  val theme = ArgusTheme.colors
  val palette = remember(theme) { MermaidPalette.of(theme) }
  var outcome by remember(source) { mutableStateOf(MermaidRenderer.cached(source, palette)) }
  LaunchedEffect(source, palette) {
    // Keeps the old picture while the other scheme's renders, rather than flashing a spinner.
    outcome = MermaidRenderer.cached(source, palette) ?: MermaidRenderer.render(source, palette)
  }
  when (val shown = outcome) {
    is MermaidRenderer.Outcome.Rendered -> MermaidRendered(source, shown.diagram.png, shown.diagram.heightDp, maxHeightDp, modifier)
    is MermaidRenderer.Outcome.Invalid -> MermaidFailed(source, shown.message, modifier)
    null -> MermaidLoading(source, modifier)
  }
}
