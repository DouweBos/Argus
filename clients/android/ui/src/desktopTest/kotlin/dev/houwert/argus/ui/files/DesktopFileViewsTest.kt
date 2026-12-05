package dev.houwert.argus.ui.files

import dev.houwert.argus.ui.platform.shortFileSize
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopFileViewsTest {
  @Test fun fileSizesReadLikeTheFileManagers() {
    assertEquals("999 B", shortFileSize(999))
    assertEquals("1 kB", shortFileSize(1000))
    assertEquals("1.5 MB", shortFileSize(1_500_000))
    assertEquals("250 MB", shortFileSize(250_000_000))
  }

  @Test fun wheelZoomStaysInTheSameRangeAsAPinch() {
    assertEquals(1.1f, zoomed(1f, -1f), 0.001f)
    assertEquals(1f, zoomed(1f, 3f))
    assertEquals(5f, zoomed(4.9f, -5f))
  }
}
