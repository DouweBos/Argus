package dev.houwert.argus.ui

import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.components.ProjectIconDecoder
import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Test

class ProjectIconsTest {
  private fun b64(text: String) = Base64.getEncoder().encodeToString(text.toByteArray())

  @Test fun onlyProjectsWithAnIconAreKeyedByRepoRoot() {
    val pngs = ProjectIconDecoder.pngs(
      listOf(
        RemoteProject("/r/web", "web", iconPng = "AAAA"),
        RemoteProject("/r/cli", "cli"),
        RemoteProject("/r/docs", "docs", iconPng = " "),
      ),
    )
    assertEquals(mapOf("/r/web" to "AAAA"), pngs)
  }

  @Test fun undecodableIconsFallBackToInitials() {
    val decoder = ProjectIconDecoder { bytes -> String(bytes).takeIf { it.startsWith("png:") } }
    val icons = decoder.icons(mapOf("/r/web" to b64("png:web"), "/r/bad" to b64("garbage"), "/r/empty" to ""))
    assertEquals(mapOf("/r/web" to "png:web"), icons)
  }

  @Test fun reListingOnlyDecodesIconsThatChanged() {
    val decoded = mutableListOf<String>()
    val decoder = ProjectIconDecoder { bytes -> String(bytes).also { decoded += it } }
    decoder.icons(mapOf("/r/web" to b64("web-1"), "/r/cli" to b64("cli-1")))
    val icons = decoder.icons(mapOf("/r/web" to b64("web-1"), "/r/cli" to b64("cli-2")))
    assertEquals(listOf("web-1", "cli-1", "cli-2"), decoded)
    assertEquals(mapOf("/r/web" to "web-1", "/r/cli" to "cli-2"), icons)
    assertEquals(emptyMap<String, String>(), decoder.icons(emptyMap()))
  }
}
