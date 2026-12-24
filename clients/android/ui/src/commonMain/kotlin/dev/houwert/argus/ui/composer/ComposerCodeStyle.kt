package dev.houwert.argus.ui.composer

import androidx.compose.foundation.text.input.OutputTransformation
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.syntax.CodeHighlighting
import dev.houwert.argus.ui.syntax.SyntaxHighlighter
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import dev.houwert.argus.ui.syntax.SyntaxLimits
import dev.houwert.argus.ui.syntax.SyntaxRun
import dev.houwert.argus.ui.theme.SyntaxPalette

/**
 * How the composer draws its draft's code: `inline` spans monospaced on [tint], ``` fenced blocks
 * monospaced in a rounded [tint] box (drawn by [drawBoxes]) with syntax colours when their
 * language is known, and backticks and language hints in [muted].
 */
class ComposerCodeStyle(private val muted: Color, val tint: Color, private val palette: SyntaxPalette) {
  private val code = SpanStyle(fontFamily = FontFamily.Monospace)

  /** Styles the field's code without touching its text or undo history. */
  val outputTransformation = OutputTransformation {
    styles(asCharSequence().toString(), ghost = false) { style, start, end -> addStyle(style, start, end) }
  }

  /** The same layout for ghost text laid over the field, so a hint lands after the styled text; no colours. */
  fun addGhostStyles(builder: AnnotatedString.Builder, text: String) {
    styles(text, ghost = true) { style, start, end -> builder.addStyle(style, start, end) }
  }

  internal fun styles(text: String, ghost: Boolean, add: (SpanStyle, Int, Int) -> Unit) {
    for (span in ComposerCodeSpans.spans(text)) {
      val end = span.range.last + 1
      add(if (span.fence || ghost) code else code.copy(background = tint), span.range.first, end)
      if (ghost) continue
      for (marker in span.markers) if (!marker.isEmpty()) add(SpanStyle(color = muted), marker.first, marker.last + 1)
      if (span.fence) {
        for (run in highlight(text, span)) add(SpanStyle(color = CodeHighlighting.color(run.capture, palette)), run.start, run.end)
      }
    }
  }

  /** A known-language fence's syntax runs, in draft coordinates. */
  private fun highlight(text: String, span: ComposerCodeSpan): List<SyntaxRun> {
    // Parsed again on every keystroke inside it, so a long paste stays plain code and typing keeps up.
    if (span.body.isEmpty() || span.body.last + 1 - span.body.first > MAX_HIGHLIGHTED) return emptyList()
    val language = span.language?.let { SyntaxLanguage.fromName(it) } ?: return emptyList()
    val body = text.substring(span.body.first, span.body.last + 1)
    val key = language to body
    val runs = cache.getOrPut(key) {
      if (cache.size >= MAX_CACHED) cache.clear()
      if (SyntaxLimits.highlightingDisabledReason(body.length, body) != null) emptyList() else SyntaxHighlighter.highlight(body, language)
    }
    val offset = span.body.first
    return runs.map { it.copy(start = it.start + offset, end = it.end + offset) }
  }

  /** Each restyle reruns on every keystroke; blocks the caret isn't in haven't changed. */
  private val cache = HashMap<Pair<SyntaxLanguage, String>, List<SyntaxRun>>()

  /**
   * One rounded box per fenced block behind the field's text, from its line tops and bottoms,
   * out into the field's padding by [outset] so the text sits inset from the box's edge.
   * [scroll] is how far the field's text has scrolled.
   */
  fun DrawScope.drawBoxes(layout: TextLayoutResult?, scroll: Int) {
    layout ?: return
    val text = layout.layoutInput.text.text
    val outset = OUTSET.toPx()
    for (span in ComposerCodeSpans.spans(text)) {
      if (!span.fence) continue
      // Clamped to the field, so a block scrolled out of view doesn't draw over what's around it.
      val top = (layout.getLineTop(layout.getLineForOffset(span.range.first)) - scroll).coerceAtLeast(-outset)
      // An unclosed fence that ends in a newline owns the empty line the caret sits on.
      val last = if (span.range.last + 1 == text.length && text.endsWith('\n')) text.length else span.range.last
      val bottom = (layout.getLineBottom(layout.getLineForOffset(last)) - scroll).coerceAtMost(size.height + outset)
      if (bottom - top <= 2f) continue
      drawRoundRect(
        tint, Offset(-outset, top + 1f), Size(size.width + outset * 2, bottom - top - 2f),
        cornerRadius = CornerRadius(RADIUS.toPx()),
      )
    }
  }

  private companion object {
    const val MAX_CACHED = 32
    /** The longest fence body highlighted. */
    const val MAX_HIGHLIGHTED = 32 * 1024
    /** Within the field's 6dp of horizontal padding. */
    val OUTSET = 5.dp
    /** The transcript code block's radius (`ArgusMetrics.radiusSmall`). */
    val RADIUS = 8.dp
  }
}
