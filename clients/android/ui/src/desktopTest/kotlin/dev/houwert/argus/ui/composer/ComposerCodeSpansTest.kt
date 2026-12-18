package dev.houwert.argus.ui.composer

import kotlin.test.Test
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import dev.houwert.argus.ui.theme.SyntaxPalette
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ComposerCodeSpansTest {
  /** The spans as the text they cover, which reads better than offsets. */
  private fun spans(text: String) = ComposerCodeSpans.ranges(text).map { text.substring(it.first, it.last + 1) }

  @Test
  fun inlineSpansKeepTheirBackticks() {
    assertEquals(listOf("`pnpm lint`", "`git push`"), spans("run `pnpm lint` then `git push`"))
  }

  @Test
  fun anUnclosedSpanIsPlainText() {
    assertEquals(emptyList(), spans("half `open"))
    assertEquals(emptyList(), spans("`a\nb`"))
  }

  @Test
  fun aSpanClosesOnlyOnARunOfTheSameLength() {
    assertEquals(listOf("``has ` inside``", "`x`"), spans("``has ` inside`` and `x`"))
  }

  @Test
  fun aFenceRunsToItsClosingLine() {
    assertEquals(listOf("```swift\nlet a = `b`\n```", "`c`"), spans("look:\n```swift\nlet a = `b`\n```\nafter `c`"))
  }

  @Test
  fun anUnclosedFenceRunsToTheEnd() {
    assertEquals(listOf("```\ncode still being typed"), spans("before\n```\ncode still being typed"))
  }

  @Test
  fun aFenceClosesOnACRLFLine() {
    assertEquals(listOf("```\r\ncode\r\n```\r"), spans("```\r\ncode\r\n```\r\nafter"))
  }

  @Test
  fun backticksOnOneLineAreInlineNotAFence() {
    assertEquals(listOf("```inline```"), spans("```inline```"))
  }

  @Test
  fun aFenceNamesItsLanguage() {
    assertEquals("swift", ComposerCodeSpans.spans("```swift title\nx\n```").first().language)
    assertEquals(null, ComposerCodeSpans.spans("```\nx\n```").first().language)
    assertEquals("ts", ComposerCodeSpans.spans("``` ts\r\nx").first().language)
  }

  @Test
  fun markersAreTheBackticksAndFenceLines() {
    val text = "a ``b`` c\n```py\nx = 1\n```"
    val spans = ComposerCodeSpans.spans(text)
    fun cut(range: IntRange) = text.substring(range.first, range.last + 1)
    assertEquals(listOf(listOf("``", "``"), listOf("```py", "```")), spans.map { span -> span.markers.map(::cut) })
    assertEquals(listOf("b", "x = 1"), spans.map { cut(it.body) })
    assertEquals(listOf(false, true), spans.map { it.fence })
  }

  @Test
  fun aFencedBlockIsDimmedAndHighlightedWithoutATint() {
    val muted = Color.Gray
    val tint = Color.DarkGray
    val palette = SyntaxPalette.Dark
    val styles = mutableListOf<Triple<SpanStyle, Int, Int>>()
    ComposerCodeStyle(muted, tint, palette).styles("```kotlin\nval a = 1\n```", ghost = false) { style, start, end ->
      styles += Triple(style, start, end)
    }
    assertTrue(styles.none { it.first.background == tint })
    assertTrue(Triple(SpanStyle(color = muted), 0, 9) in styles)
    assertTrue(Triple(SpanStyle(color = muted), 20, 23) in styles)
    assertTrue(styles.any { it.first.color == palette.keyword && it.second == 10 && it.third == 13 })
  }
}
