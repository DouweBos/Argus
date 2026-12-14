package dev.houwert.argus.ui.imageeditor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.ui.components.AccentLink
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.SegmentedControl
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.redo
import dev.houwert.argus.ui.icons.rotateLeft
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A sheet over the window: tools on top, the canvas with the marks in a right column, the footer's actions. */
@Composable
actual fun ImageEditor(attachment: RemoteImageAttachment, edits: ImageEdits, onDone: (ImageEdits) -> Unit, onCancel: () -> Unit) {
  val theme = ArgusTheme.colors
  val source by rememberImageEditorSource(attachment)
  val shape = RoundedCornerShape(12.dp)
  Dialog(onDismissRequest = onCancel, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnClickOutside = false)) {
    Box(
      Modifier.widthIn(max = 1180.dp).fillMaxWidth(0.92f).fillMaxHeight(0.9f)
        .clip(shape).background(theme.bg).border(1.dp, theme.border, shape),
    ) {
      val loaded = source
      if (loaded == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(Modifier.size(28.dp), color = theme.textMuted, strokeWidth = 2.dp)
        }
        return@Box
      }
      val state = remember(loaded) { ImageEditorState(edits, loaded.size.width, loaded.size.height) }
      EditorSheet(state, loaded, onDone, onCancel)
    }
  }
}

@Composable
private fun EditorSheet(state: ImageEditorState, loaded: ImageEditorSource, onDone: (ImageEdits) -> Unit, onCancel: () -> Unit) {
  val theme = ArgusTheme.colors
  val focus = remember { FocusRequester() }
  val focusManager = LocalFocusManager.current
  LaunchedEffect(Unit) { focus.requestFocus() }
  Column(
    Modifier.fillMaxSize().focusRequester(focus).focusable()
      .onPreviewKeyEvent { state.handleKey(it, { state.finish(true, onDone, onCancel) }) { state.finish(false, onDone, onCancel) } },
  ) {
    Row(
      Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      Text("Edit Image", color = theme.text, style = ArgusTheme.typography.headline)
      Box(Modifier.weight(1f))
      SegmentedControl(state.tool, ImageEditTool.entries.map { it to it.label }, Modifier.width(440.dp)) {
        state.tool = it
        focus.requestFocus()
      }
      IconBtn(Icon.rotateLeft, "Rotate Left") { state.rotateLeft() }
    }
    Row(Modifier.fillMaxWidth().weight(1f)) {
      ImageEditCanvas(
        state, rememberRotated(loaded, state.edits.rotation), zoomable = false,
        Modifier.weight(1f).fillMaxHeight().background(theme.mediaBg)
          // A click on the image takes focus back from a note, so the tool keys work again.
          .pointerInput(Unit) {
            awaitPointerEventScope {
              while (true) {
                awaitPointerEvent(PointerEventPass.Initial)
                if (state.noteFocused) {
                  focusManager.clearFocus()
                  focus.requestFocus()
                }
              }
            }
          },
        inset = 16.dp,
      )
      SideColumn(state)
    }
    Footer(state, { state.finish(true, onDone, onCancel) }) { state.finish(false, onDone, onCancel) }
  }
}

@Composable
private fun SideColumn(state: ImageEditorState) {
  val theme = ArgusTheme.colors
  Column(
    Modifier.width(320.dp).fillMaxHeight().background(theme.bgSecondary).verticalScroll(rememberScrollState()).padding(16.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    if (state.tool == ImageEditTool.Crop) {
      Text("Crop", color = theme.text, style = argusFont(13, FontWeight.SemiBold))
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        CropAspectMenu(state)
        AccentLink("Reset", enabled = state.edits.crop != null, size = 13) { state.resetCrop() }
      }
    }
    Text("Marks", color = theme.text, style = argusFont(13, FontWeight.SemiBold))
    ImageMarkList(state, Modifier.fillMaxWidth())
  }
}

@Composable
private fun Footer(state: ImageEditorState, onDone: () -> Unit, onCancel: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Text(
      state.footerText(touch = false), Modifier.weight(1f), color = if (state.isWarning) theme.warning else theme.textSecondary,
      style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
    IconBtn(Icon.undo, "Undo (Ctrl+Z)", size = 18.dp, enabled = state.canUndo) { state.undo() }
    IconBtn(Icon.redo, "Redo (Ctrl+Shift+Z)", size = 18.dp, enabled = state.canRedo) { state.redo() }
    Btn("Clear All", tone = ButtonTone.Ghost, small = true, hugs = true, enabled = state.hasEdits) { state.clearAll() }
    Btn("Cancel", tone = ButtonTone.Secondary, small = true, hugs = true, onClick = onCancel)
    Btn("Done", small = true, hugs = true, onClick = onDone)
  }
}

/** C, P, B, A, D and R pick a tool outside a note; Ctrl+Z and Ctrl+Shift+Z undo and redo; Return applies a crop; Ctrl+Return is Done. */
private fun ImageEditorState.handleKey(event: KeyEvent, done: () -> Unit, cancel: () -> Unit): Boolean {
  if (event.type != KeyEventType.KeyDown) return false
  val command = event.isCtrlPressed || event.isMetaPressed
  val enter = event.key == Key.Enter || event.key == Key.NumPadEnter
  when {
    event.key == Key.Escape -> cancel()
    command && enter -> done()
    // A focused note keeps its own typing and text undo.
    noteFocused -> return false
    command && event.key == Key.Z -> if (event.isShiftPressed) redo() else undo()
    command && event.key == Key.Y -> redo()
    command || event.isAltPressed -> return false
    enter && tool == ImageEditTool.Crop -> tool = ImageEditTool.Pin
    else -> tool = TOOL_KEYS[event.key] ?: return false
  }
  return true
}

private val TOOL_KEYS = mapOf(
  Key.C to ImageEditTool.Crop,
  Key.P to ImageEditTool.Pin,
  Key.B to ImageEditTool.Box,
  Key.A to ImageEditTool.Arrow,
  Key.D to ImageEditTool.Draw,
  Key.R to ImageEditTool.Redact,
)
