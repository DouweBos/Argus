package dev.houwert.argus.desktop.runtime

import androidx.compose.foundation.background
import dev.houwert.argus.desktopkit.window.WindowShot
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import dev.houwert.argus.app.screens.devices.DeviceToolsPanel
import dev.houwert.argus.core.devices.DeviceToolsModel
import dev.houwert.argus.kit.protocol.generated.RemotePlatform
import dev.houwert.argus.kit.util.ArtifactLink
import dev.houwert.argus.ui.components.PillTab
import dev.houwert.argus.ui.components.PillTabBar
import dev.houwert.argus.ui.files.PdfDocumentView
import dev.houwert.argus.ui.files.SandboxedHtmlView
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.mermaid.MermaidDiagramView
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.transcript.ArtifactViewer
import dev.houwert.argus.ui.transcript.MarkdownDocument
import java.io.File
import kotlinx.coroutines.delay

/**
 * The runtime panels on their own, without the shell or (for these tabs) a host, for development:
 * `./gradlew :desktop:runtimePreview`. `-Dargus.preview.tab=<id>` opens a tab and
 * `-Dargus.preview.shot=<png>` saves this window once it has settled, then quits.
 */
fun main() {
  RuntimeSetup.install()
  application {
    val tab = remember { System.getProperty("argus.preview.tab") ?: "mermaid" }
    val shot = remember { System.getProperty("argus.preview.shot") }
    Window(
      onCloseRequest = { RuntimeSetup.shutdown(); exitApplication() },
      state = rememberWindowState(size = DpSize(1100.dp, 800.dp)),
      title = "Argus Runtime Preview",
    ) {
      if (shot != null) {
        LaunchedEffect(Unit) {
          delay(System.getProperty("argus.preview.wait")?.toLongOrNull() ?: 8_000)
          WindowShot.save(window, File(shot))
          RuntimeSetup.shutdown()
          exitApplication()
        }
      }
      ArgusTheme(dark = System.getProperty("argus.preview.theme") != "light") { PreviewTabs(tab) }
    }
  }
}

@Composable
private fun PreviewTabs(initial: String) {
  var tab by remember { mutableStateOf(initial) }
  val tabs = listOf(
    PillTab("mermaid", "Mermaid", Icon.design),
    PillTab("html", "HTML", Icon.web),
    PillTab("pdf", "PDF", Icon.file),
    PillTab("artifact", "Artifact", Icon.artifact),
    PillTab("device-tools", "Device Tools", Icon.tools),
  )
  Column(Modifier.fillMaxSize().background(ArgusTheme.colors.bg)) {
    PillTabBar(tabs, tab, { tab = it }, Modifier.padding(12.dp), compact = true)
    Box(Modifier.weight(1f).fillMaxWidth()) {
      when (tab) {
        "mermaid" -> Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
          MermaidDiagramView("flowchart LR\n  A[Agent] --> B{Tests pass?}\n  B -- yes --> C[Merge]\n  B -- no --> A")
          Box(Modifier.padding(8.dp))
          MermaidDiagramView("flowchart LR\n  A -->")
        }
        "html" -> SandboxedHtmlView(PREVIEW_HTML, previewDocument, allowNetwork = false, Modifier.fillMaxSize())
        "pdf" -> PdfDocumentView(PreviewFixtures.pdf(), Modifier.fillMaxSize())
        "artifact" -> ArtifactViewer(ArtifactLink("https://example.com/", "Example", ArtifactLink.Action.OPEN), Modifier.fillMaxSize())
        "device-tools" -> Box(Modifier.width(420.dp)) {
          val model = remember {
            DeviceToolsModel({ null }, "emulator-5554", RemotePlatform.android).apply { fill(PreviewFixtures.androidDeviceTools()) }
          }
          DeviceToolsPanel(model, saver = null)
        }
      }
    }
  }
}

private val previewDocument = MarkdownDocument(
  path = "site/index.html",
  loadFile = { path -> if (path == "site/style.css") "body { font-family: sans-serif; background: #224; color: #eef; }".toByteArray() else null },
  open = { println("[runtime-preview] open $it") },
)

private const val PREVIEW_HTML = """<!doctype html><html><head><link rel="stylesheet" href="style.css"></head>
<body><h1>Sandboxed page</h1><p id="net">Checking the network</p>
<script>fetch('https://example.com').then(() => net.textContent = 'Network reachable').catch(() => net.textContent = 'Network blocked');</script>
</body></html>"""
