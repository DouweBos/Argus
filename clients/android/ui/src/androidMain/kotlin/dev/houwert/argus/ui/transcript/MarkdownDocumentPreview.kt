package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.theme.ArgusTheme

@androidx.compose.ui.tooling.preview.Preview(name = "Markdown preview", heightDp = 640)
@Composable
private fun MarkdownDocumentPreview() {
  ArgusTheme(dark = false) {
    val document = remember { MarkdownDocument("docs/README.md", loadFile = { null }, open = {}) }
    androidx.compose.runtime.CompositionLocalProvider(LocalMarkdownDocument provides document) {
      MarkdownView(
        """
        # Argus
        See the [guide](guide.md) and [the source](../src/a.ts#L12).

        ![CI](https://example.com/ci.svg) ![Screenshot](img/shot.png)

        - [x] Mermaid in transcripts
        - [ ] PDF previews

        ```mermaid
        flowchart LR
          A --> B
        ```
        """.trimIndent(),
        Modifier.background(ArgusTheme.colors.bg).padding(16.dp),
      )
    }
  }
}
