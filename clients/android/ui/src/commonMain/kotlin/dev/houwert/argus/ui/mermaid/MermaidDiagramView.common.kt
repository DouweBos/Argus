package dev.houwert.argus.ui.mermaid

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** A Mermaid block drawn as its diagram; on failure, Mermaid's error over the source. */
@Composable
expect fun MermaidDiagramView(source: String, modifier: Modifier = Modifier, maxHeightDp: Float = 420f)
