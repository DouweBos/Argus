package dev.houwert.argus.ui.imageeditor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.ui.components.AccentLink
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.redo
import dev.houwert.argus.ui.icons.rotateLeft
import dev.houwert.argus.ui.platform.fullScreenDialogProperties
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Full screen: Cancel and Done on top, the canvas, the marks in a drawer under it, the tools along the bottom. */
@Composable
actual fun ImageEditor(attachment: RemoteImageAttachment, edits: ImageEdits, onDone: (ImageEdits) -> Unit, onCancel: () -> Unit) {
  val theme = ArgusTheme.colors
  val source by rememberImageEditorSource(attachment)
  Dialog(onDismissRequest = onCancel, properties = fullScreenDialogProperties()) {
    Column(Modifier.fillMaxSize().background(theme.bg).statusBarsPadding().navigationBarsPadding().imePadding()) {
      val loaded = source
      if (loaded == null) {
        NavigationBar(null, onCancel, null)
        Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(Modifier.size(28.dp), color = theme.textMuted, strokeWidth = 2.dp)
        }
        return@Column
      }
      val state = remember(loaded) { ImageEditorState(edits, loaded.size.width, loaded.size.height) }
      BackHandler { state.finish(false, onDone, onCancel) }
      NavigationBar(state, { state.finish(false, onDone, onCancel) }) { state.finish(true, onDone, onCancel) }
      ImageEditCanvas(
        state, rememberRotated(loaded, state.edits.rotation), zoomable = true,
        // Crop handles sit near the screen's edges, where a swipe would otherwise go back.
        Modifier.fillMaxWidth().weight(1f).background(theme.mediaBg).systemGestureExclusion(), inset = 12.dp,
      )
      if (state.tool == ImageEditTool.Crop) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
          CropAspectMenu(state)
          Box(Modifier.weight(1f))
          AccentLink("Reset", enabled = state.edits.crop != null) { state.resetCrop() }
        }
      }
      Footer(state)
      MarkDrawer(state)
      HorizontalDivider(color = theme.border)
      ToolBar(state)
    }
  }
}

@Composable
private fun NavigationBar(state: ImageEditorState?, onCancel: () -> Unit, onDone: (() -> Unit)?) {
  val theme = ArgusTheme.colors
  Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp).height(48.dp), contentAlignment = Alignment.Center) {
    AccentLink("Cancel", Modifier.align(Alignment.CenterStart), size = 17, onClick = onCancel)
    Text("Edit Image", Modifier.semantics { heading() }, color = theme.text, style = ArgusTheme.typography.headline)
    if (onDone != null && state != null) {
      AccentLink("Done", Modifier.align(Alignment.CenterEnd), size = 17, onClick = onDone)
    }
  }
}

/** The tool's hint or the cut-marks warning, then undo, redo and clear. */
@Composable
private fun Footer(state: ImageEditorState) {
  val theme = ArgusTheme.colors
  Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(
      state.footerText(touch = true), Modifier.weight(1f), color = if (state.isWarning) theme.warning else theme.textSecondary,
      style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis,
    )
    IconBtn(Icon.undo, "Undo", enabled = state.canUndo) { state.undo() }
    IconBtn(Icon.redo, "Redo", enabled = state.canRedo) { state.redo() }
    IconBtn(Icon.trash, "Clear All", enabled = state.hasEdits) { state.clearAll() }
  }
}

/** The numbered marks, folded away to give the canvas the room. */
@Composable
private fun MarkDrawer(state: ImageEditorState) {
  val theme = ArgusTheme.colors
  var open by rememberSaveable { mutableStateOf(true) }
  val count = state.edits.marks.size
  HorizontalDivider(color = theme.border)
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().argusClickable(interaction, label = if (open) "Hide marks" else "Show marks") { open = !open }
      .padding(horizontal = 16.dp, vertical = 10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(if (count == 0) "Marks" else "Marks ($count)", Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.SemiBold))
    Icon(if (open) Icon.chevronDown else Icon.chevronUp, null, Modifier.size(16.dp), tint = theme.textMuted)
  }
  if (open) {
    ImageMarkList(state, Modifier.fillMaxWidth().heightIn(max = 200.dp).verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 8.dp, bottom = 8.dp))
  }
}

@Composable
private fun ToolBar(state: ImageEditorState) {
  Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
    for (tool in ImageEditTool.entries) {
      ToolButton(tool.icon, tool.label, state.tool == tool, Modifier.weight(1f)) {
        if (state.noteFocused) state.noteFocused = false
        state.tool = tool
      }
    }
    ToolButton(Icon.rotateLeft, "Rotate", false, Modifier.weight(1f), label = "Rotate Left") { state.rotateLeft() }
  }
}

@Composable
private fun ToolButton(
  icon: ImageVector,
  title: String,
  selected: Boolean,
  modifier: Modifier,
  label: String = title,
  onClick: () -> Unit,
) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val tint = if (selected) theme.accent else theme.textSecondary
  Column(
    modifier.argusClickable(interaction, shape = RoundedCornerShape(8.dp), role = Role.Tab, label = label, onClick = onClick)
      .semantics { this.selected = selected }
      .background(if (selected) theme.accentSoft else androidx.compose.ui.graphics.Color.Transparent, RoundedCornerShape(8.dp))
      .padding(vertical = 6.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(2.dp),
  ) {
    Icon(icon, null, Modifier.size(22.dp), tint = tint)
    Text(title, color = tint, style = argusFont(11, if (selected) FontWeight.SemiBold else FontWeight.Medium), maxLines = 1)
  }
}
