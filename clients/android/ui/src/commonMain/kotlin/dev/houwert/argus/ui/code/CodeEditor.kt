package dev.houwert.argus.ui.code

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isCtrlPressed
import androidx.compose.ui.input.pointer.isMetaPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.syntax.CodeHighlighting
import dev.houwert.argus.ui.syntax.SyntaxHighlighter
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import dev.houwert.argus.ui.syntax.SyntaxLimits
import dev.houwert.argus.ui.syntax.SyntaxRun
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/**
 * An editable code view: a monospaced text field with line numbers, coloured by the same highlighter
 * and palette as [CodeView], re-highlighting shortly after typing stops. Tab indents with spaces.
 *
 * [text] is the source of truth; a change from outside (a reload) replaces what's in the field.
 * [focusLine] (1-based) moves the caret there and scrolls to it.
 */
@Composable
fun CodeEditor(
  text: String,
  onTextChange: (String) -> Unit,
  language: SyntaxLanguage?,
  modifier: Modifier = Modifier,
  readOnly: Boolean = false,
  focusLine: Int? = null,
  fontSize: Float = 13f,
  /** Extra styling over the syntax colours, as diagnostics' underlines; offsets into [text]. */
  decorations: List<CodeDecoration> = emptyList(),
  /** The caret moved: its offset into [text]. */
  onCaret: (Int) -> Unit = {},
  /** Laid-out text, for mapping the pointer to an offset (hover, go to definition). */
  onLayout: (TextLayoutResult) -> Unit = {},
  /** Key handling ahead of the field's own, as save. */
  onKey: (androidx.compose.ui.input.key.KeyEvent) -> Boolean = { false },
  /** The pointer rests over [text] at an offset (null when it leaves); the point is in the editor's coordinates. */
  onHover: ((offset: Int?, at: Offset) -> Unit)? = null,
  /** Ctrl- or Cmd-click at an offset, as go to definition. */
  onJump: ((offset: Int) -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  val palette = theme.syntax
  var field by remember { mutableStateOf(TextFieldValue(text)) }
  if (field.text != text) field = field.copy(text = text, selection = clamp(field.selection, text.length))
  val runs by produceState(emptyList<SyntaxRun>(), text, language) {
    if (language == null || SyntaxLimits.highlightingDisabledReason(text.length, text) != null) {
      value = emptyList()
      return@produceState
    }
    delay(120)
    value = withContext(Dispatchers.Default) { SyntaxHighlighter.highlight(text, language) }
  }
  val style = argusFont(fontSize, mono = true).copy(color = theme.text)
  val lineCount = remember(text) { text.count { it == '\n' } + 1 }
  val vertical = rememberScrollState()
  var layout by remember { mutableStateOf<TextLayoutResult?>(null) }

  LaunchedEffect(focusLine, layout != null) {
    val line = focusLine ?: return@LaunchedEffect
    val laid = layout ?: return@LaunchedEffect
    val index = (line - 1).coerceIn(0, laid.lineCount - 1)
    val offset = laid.getLineStart(index)
    field = field.copy(selection = TextRange(offset))
    vertical.scrollTo(maxOf(0, laid.getLineTop(index).toInt() - 120))
  }

  val transformation = remember(runs, decorations, palette) {
    VisualTransformation { source ->
      val builder = AnnotatedString.Builder(CodeHighlighting.annotated(source.text, runs.filter { it.end <= source.text.length }, palette))
      for (d in decorations) {
        val start = d.start.coerceIn(0, source.text.length)
        val end = d.end.coerceIn(start, source.text.length)
        if (end > start) builder.addStyle(d.style, start, end)
      }
      TransformedText(builder.toAnnotatedString(), OffsetMapping.Identity)
    }
  }

  Row(modifier.fillMaxSize().background(theme.bg).verticalScroll(vertical)) {
    Text(
      (1..lineCount).joinToString("\n"),
      Modifier.padding(start = 8.dp, end = 12.dp, top = 6.dp).widthIn(min = 24.dp),
      color = theme.textMuted, style = style, textAlign = TextAlign.End, softWrap = false,
    )
    Box(Modifier.weight(1f).horizontalScroll(rememberScrollState())) {
      BasicTextField(
        field,
        { next ->
          field = next
          onCaret(next.selection.start)
          if (next.text != text) onTextChange(next.text)
        },
        Modifier.padding(top = 6.dp, end = 24.dp).widthIn(min = 400.dp).fillMaxWidth()
          .pointerInput(onHover, onJump) {
            // Observes without consuming, so selection and the caret work as before.
            awaitPointerEventScope {
              while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val change = event.changes.firstOrNull() ?: continue
                val offset = layout?.let { laid ->
                  if (change.position.y > laid.size.height) null else laid.getOffsetForPosition(change.position)
                }
                when (event.type) {
                  PointerEventType.Move -> onHover?.invoke(offset, change.position)
                  PointerEventType.Exit -> onHover?.invoke(null, change.position)
                  PointerEventType.Press -> {
                    val jump = event.keyboardModifiers.isCtrlPressed || event.keyboardModifiers.isMetaPressed
                    if (jump && offset != null && onJump != null) {
                      change.consume()
                      onJump(offset)
                    }
                  }
                  else -> Unit
                }
              }
            }
          }
          .onPreviewKeyEvent { event ->
          if (onKey(event)) return@onPreviewKeyEvent true
          if (readOnly || event.type != KeyEventType.KeyDown || event.key != Key.Tab || event.isShiftPressed) return@onPreviewKeyEvent false
          val next = field.text.replaceRange(field.selection.min, field.selection.max, INDENT)
          field = TextFieldValue(next, TextRange(field.selection.min + INDENT.length))
          onTextChange(next)
          true
        },
        readOnly = readOnly,
        textStyle = style,
        cursorBrush = SolidColor(theme.accent),
        visualTransformation = transformation,
        onTextLayout = {
          layout = it
          onLayout(it)
        },
      )
    }
  }
}

/** A styled range in a [CodeEditor], drawn over the syntax colours. */
data class CodeDecoration(val start: Int, val end: Int, val style: androidx.compose.ui.text.SpanStyle)

private const val INDENT = "  "

private fun clamp(range: TextRange, length: Int) = TextRange(range.start.coerceIn(0, length), range.end.coerceIn(0, length))
