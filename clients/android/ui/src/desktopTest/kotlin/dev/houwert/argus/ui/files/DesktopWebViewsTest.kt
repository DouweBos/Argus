package dev.houwert.argus.ui.files

import dev.houwert.argus.ui.mermaid.MermaidRenderer
import dev.houwert.argus.ui.web.WebEngine
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class DesktopWebViewsTest {
  @Test fun previewUrlsResolveToWorktreePathsOnly() {
    assertEquals("site/a b.css", previewPath(previewUrl("site/a b.css")))
    assertNull(previewPath("https://example.com/site/index.html"))
    assertNull(previewPath("http://argus-preview.invalid/index.html"))
    assertNull(previewPath("https://argus-preview.invalid/../secret"))
  }

  @Test fun theWebEngineRunsOffTheMacAndOnAMacOnlyBesideJcef() {
    assertNull(WebEngine.unsupportedReason("Windows 11", "C:/jdk"))
    assertNull(WebEngine.unsupportedReason("Linux", "/usr/lib/jvm"))
    val plain = Files.createTempDirectory("jdk").resolve("Contents/Home").toFile().apply { mkdirs() }
    assertNotNull(WebEngine.unsupportedReason("Mac OS X", plain.path))
    plain.resolve("../Frameworks/Chromium Embedded Framework.framework").mkdirs()
    assertNull(WebEngine.unsupportedReason("Mac OS X", plain.path))
  }

  @Test fun mermaidRepliesBecomeDiagramsOrTidyErrors() {
    val drawn = MermaidRenderer.outcome("""{"png":"iVBORw0KGgo=","width":200,"height":100,"scale":2}""")
    assertIs<MermaidRenderer.Outcome.Rendered>(drawn)
    assertEquals(100f, drawn.diagram.heightDp)
    assertEquals(MermaidRenderer.Outcome.Invalid("Parse error"), MermaidRenderer.outcome("""{"error":"Parse error\nExpecting 'A'"}"""))
    assertEquals(MermaidRenderer.Outcome.Invalid("Mermaid returned nothing."), MermaidRenderer.outcome("{}"))
  }
}
