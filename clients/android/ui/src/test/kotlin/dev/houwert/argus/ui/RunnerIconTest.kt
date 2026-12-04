package dev.houwert.argus.ui

import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import dev.houwert.argus.ui.gallery.galleryRunnerIcons
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.RunnerIcons
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class RunnerIconTest {
  @Test
  fun everyBuiltInMarkParses() {
    assertTrue(galleryRunnerIcons.size >= 10)
    for ((id, icon) in galleryRunnerIcons) {
      val vector = RunnerIcons.vector(icon)
      val paths = (vector.root.first() as VectorGroup).filterIsInstance<VectorPath>()
      assertEquals(id, icon.paths.size, paths.size)
      assertTrue(id, paths.all { it.pathData.isNotEmpty() })
      assertEquals(id, icon.width.toFloat(), vector.viewportWidth)
    }
  }

  @Test
  fun aTallMarkKeepsItsAspect() {
    val vector = RunnerIcons.vector(galleryRunnerIcons.getValue("cursor"))
    assertEquals(466.73f / 532.09f, vector.defaultWidth.value / vector.defaultHeight.value, 0.001f)
  }

  @Test
  fun noMarkFallsBackToTheTerminalGlyph() {
    assertSame(Icon.terminal, RunnerIcons.of(null))
    val codex = galleryRunnerIcons.getValue("codex")
    assertSame(RunnerIcons.of(codex), RunnerIcons.of(codex))
  }
}
