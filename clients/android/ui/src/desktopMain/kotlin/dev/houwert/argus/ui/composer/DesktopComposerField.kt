package dev.houwert.argus.ui.composer

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.draw.drawBehind
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop

/**
 * The desktop composer's field: grows with its text, draws the placeholder or a command's hint
 * as ghost text, and takes the keyboard through [ComposerKeymap]. Ctrl/Cmd+V with an image or
 * files on the clipboard goes to [onPasteAttachments] instead of the text.
 */
@Composable
internal fun DesktopComposerField(
  composer: ComposerModel,
  placeholder: String?,
  modifier: Modifier = Modifier,
  enabled: Boolean = true,
  focusRequester: FocusRequester = FocusRequester(),
  onKey: (ComposerKey) -> Boolean,
  onPasteAttachments: (() -> Unit)?,
) {
  composer.observe()
  val theme = ArgusTheme.colors
  val style = argusFont(14).copy(color = theme.text)
  val state = rememberTextFieldState(composer.text.value)
  val syntax = ArgusTheme.syntax
  val codeStyle = remember(theme.textMuted, theme.bgTertiary, syntax) { ComposerCodeStyle(theme.textMuted, theme.bgTertiary, syntax) }
  val scroll = rememberScrollState()
  var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
  LaunchedEffect(state, composer) {
    combine(composer.text, composer.caret) { _, _ -> }.collect {
      val text = composer.text.value
      val caret = composer.caret.value
      if (state.text.toString() != text) {
        state.edit {
          replace(0, length, text)
          selection = TextRange(caret.coerceIn(0, text.length))
        }
      }
    }
  }
  LaunchedEffect(state, composer) {
    snapshotFlow { state.text.toString() to state.selection.start }.drop(1).collect { (text, caret) ->
      if (text != composer.text.value) composer.setText(text, caret) else composer.setCaret(caret)
    }
  }
  Box(modifier.fillMaxWidth().heightIn(min = ComposerMetrics.collapsedFieldHeight, max = ComposerMetrics.maxFieldHeight)) {
    BasicTextField(
      state = state,
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 6.dp, vertical = 8.dp)
        .drawBehind { with(codeStyle) { drawBoxes(layout, scroll.value) } }
        .focusRequester(focusRequester)
        .onPreviewKeyEvent { event ->
          if (onPasteAttachments != null && isPaste(event)) {
            // The clipboard is read off the key event; text still pastes the usual way.
            onPasteAttachments()
            return@onPreviewKeyEvent false
          }
          desktopComposerKey(event)?.let(onKey) ?: false
        }
        .semantics { contentDescription = "Message" },
      enabled = enabled,
      textStyle = style,
      cursorBrush = SolidColor(theme.accent),
      outputTransformation = codeStyle.outputTransformation,
      onTextLayout = { getResult -> layout = getResult() },
      scrollState = scroll,
      lineLimits = TextFieldLineLimits.MultiLine(minHeightInLines = 1, maxHeightInLines = 8),
    )
    val ghost = when {
      composer.text.value.isEmpty() -> placeholder?.let { buildAnnotatedString { withStyle(SpanStyle(color = theme.textMuted)) { append(it) } } }
      else -> composer.argumentHint?.let { hint ->
        buildAnnotatedString {
          // Styled like the field, so the hint lands after monospaced code too.
          withStyle(SpanStyle(color = Color.Transparent)) { append(composer.text.value) }
          codeStyle.addGhostStyles(this, composer.text.value)
          withStyle(SpanStyle(color = theme.textMuted)) { append(hint) }
        }
      }
    }
    if (ghost != null) {
      Text(
        ghost, Modifier.padding(horizontal = 6.dp, vertical = 8.dp), style = style,
        maxLines = if (composer.text.value.isEmpty()) 1 else 8, overflow = TextOverflow.Ellipsis,
      )
    }
  }
}

private fun isPaste(event: KeyEvent) =
  event.type == KeyEventType.KeyDown && event.key == Key.V && (event.isCtrlPressed || event.isMetaPressed) && !event.isShiftPressed

/** A key the composer acts on; key-downs only, so a press is handled once. */
internal fun desktopComposerKey(event: KeyEvent): ComposerKey? {
  if (event.type != KeyEventType.KeyDown) return null
  val command = event.isCtrlPressed || event.isMetaPressed
  return when (event.key) {
    Key.Enter, Key.NumPadEnter -> ComposerKey.Return(event.isShiftPressed)
    Key.Tab -> ComposerKey.Tab(event.isShiftPressed)
    Key.DirectionUp -> if (command || event.isShiftPressed) null else ComposerKey.Up
    Key.DirectionDown -> if (command || event.isShiftPressed) null else ComposerKey.Down
    Key.Escape -> ComposerKey.Escape
    Key.Period -> if (command) ComposerKey.CommandPeriod else null
    else -> null
  }
}
