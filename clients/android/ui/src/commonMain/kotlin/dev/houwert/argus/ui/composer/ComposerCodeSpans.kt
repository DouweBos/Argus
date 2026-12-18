package dev.houwert.argus.ui.composer

/**
 * One code span in the composer's draft; ranges are end exclusive.
 *
 * [markers] draw dimmed: an inline span's backtick runs, a fence's opening line (its language
 * hint with it) and its closing line. [body] is the code itself. [language] is a fence's hint,
 * the first word after its backticks.
 */
data class ComposerCodeSpan(
  val range: IntRange,
  val markers: List<IntRange>,
  val body: IntRange,
  val language: String?,
  val fence: Boolean,
)

/**
 * Where the composer's draft has markdown code, so the field can draw it as code while you
 * type: `inline` spans (a run of backticks closed by a run of the same length on the same line)
 * and ``` fenced blocks, which run to their closing fence or, still being typed, to the end.
 * The text itself is never changed.
 */
object ComposerCodeSpans {
  /** Ranges (end exclusive), in order and non-overlapping. */
  fun ranges(text: String): List<IntRange> = spans(text).map { it.range }

  /** The spans in order, non-overlapping. */
  fun spans(text: String): List<ComposerCodeSpan> {
    val spans = mutableListOf<ComposerCodeSpan>()
    var lineStart = 0
    while (lineStart < text.length) {
      val lineEnd = lineEnd(text, lineStart)
      val fence = openingFence(text, lineStart, lineEnd)
      if (fence != null) {
        var close = lineEnd + 1
        var closing: IntRange? = null
        while (close < text.length) {
          val closeEnd = lineEnd(text, close)
          if (isClosingFence(text, close, closeEnd, fence.first)) {
            closing = close until closeEnd
            break
          }
          close = closeEnd + 1
        }
        val end = closing?.let { it.last + 1 } ?: text.length
        val bodyStart = minOf(lineEnd + 1, end)
        val bodyEnd = closing?.let { maxOf(bodyStart, it.first - 1) } ?: end
        spans += ComposerCodeSpan(
          range = lineStart until end,
          markers = listOfNotNull(lineStart until lineEnd, closing),
          body = bodyStart until bodyEnd,
          language = text.substring(fence.second, lineEnd).trim().split(' ', '\t').firstOrNull()?.takeIf { it.isNotEmpty() },
          fence = true,
        )
        lineStart = end + 1
        continue
      }
      inlineSpans(text, lineStart, lineEnd, spans)
      lineStart = lineEnd + 1
    }
    return spans
  }

  private fun lineEnd(text: String, start: Int): Int = text.indexOf('\n', start).let { if (it < 0) text.length else it }

  private fun run(text: String, start: Int, end: Int): Int {
    var index = start
    while (index < end && text[index] == '`') index++
    return index - start
  }

  private fun indent(text: String, start: Int, end: Int): Int {
    var index = start
    while (index < end && index - start < 3 && text[index] == ' ') index++
    return index
  }

  /** Up to three spaces, three or more backticks, and an info string without a backtick: its length and where its info starts. */
  private fun openingFence(text: String, start: Int, end: Int): Pair<Int, Int>? {
    val index = indent(text, start, end)
    val length = run(text, index, end)
    if (length < 3) return null
    return if (text.substring(index + length, end).contains('`')) null else length to index + length
  }

  private fun isClosingFence(text: String, start: Int, end: Int, length: Int): Boolean {
    val index = indent(text, start, end)
    val run = run(text, index, end)
    return run >= length && text.substring(index + run, end).isBlank()
  }

  private fun inlineSpans(text: String, start: Int, end: Int, into: MutableList<ComposerCodeSpan>) {
    var index = start
    while (index < end) {
      if (text[index] != '`') {
        index++
        continue
      }
      val length = run(text, index, end)
      var search = index + length
      var closed: Int? = null
      while (search < end) {
        if (text[search] != '`') {
          search++
          continue
        }
        val candidate = run(text, search, end)
        if (candidate == length) {
          closed = search + candidate
          break
        }
        search += candidate
      }
      if (closed != null) {
        into += ComposerCodeSpan(
          range = index until closed,
          markers = listOf(index until index + length, closed - length until closed),
          body = index + length until closed - length,
          language = null,
          fence = false,
        )
        index = closed
      } else {
        index += length
      }
    }
  }
}
