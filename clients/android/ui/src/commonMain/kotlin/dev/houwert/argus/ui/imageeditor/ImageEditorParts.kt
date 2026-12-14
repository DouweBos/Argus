package dev.houwert.argus.ui.imageeditor

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.composer.ImageAttachments
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.crop
import dev.houwert.argus.ui.icons.draw
import dev.houwert.argus.ui.icons.markArrow
import dev.houwert.argus.ui.icons.markBox
import dev.houwert.argus.ui.icons.markPin
import dev.houwert.argus.ui.icons.redact
import dev.houwert.argus.ui.platform.decodeImageBounded
import dev.houwert.argus.ui.platform.imagePixelSize
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** How an editing session ended, for the app shell to count: never what was drawn or typed. */
data class ImageEditorOutcome(
  val done: Boolean,
  val marks: Int,
  val cropped: Boolean,
  val rotated: Boolean,
  val redacted: Boolean,
  val drew: Boolean,
) {
  /** `0`, `1`, `2-5` or `6+`. */
  val marksBucket: String get() = when { marks <= 1 -> "$marks"; marks <= 5 -> "2-5"; else -> "6+" }

  companion object {
    fun of(edits: ImageEdits, done: Boolean) = ImageEditorOutcome(
      done, edits.marks.size, edits.crop != null, edits.rotation != 0, edits.redactions.isNotEmpty(), edits.strokes.isNotEmpty(),
    )
  }
}

/** Where each app sends the editor's outcome; the shell sets it, since only it knows its telemetry. */
object ImageEditorEvents {
  @Volatile var sink: ((ImageEditorOutcome) -> Unit)? = null

  fun report(outcome: ImageEditorOutcome) = sink?.invoke(outcome)
}

val ImageEditTool.icon: ImageVector
  get() = when (this) {
    ImageEditTool.Crop -> Icon.crop
    ImageEditTool.Pin -> Icon.markPin
    ImageEditTool.Box -> Icon.markBox
    ImageEditTool.Arrow -> Icon.markArrow
    ImageEditTool.Draw -> Icon.draw
    ImageEditTool.Redact -> Icon.redact
  }

/** The source image decoded for editing, at most this many pixels a side; the sent one is redrawn at full size. */
private const val DISPLAY_SIDE = 2048

class ImageEditorSource(val image: ImageBitmap, val size: IntSize)

/** Decodes the attachment off the main thread; null until it has, or when it can't. */
@Composable
fun rememberImageEditorSource(attachment: RemoteImageAttachment): State<ImageEditorSource?> =
  produceState<ImageEditorSource?>(null, attachment) {
    value = withContext(Dispatchers.Default) {
      val bytes = ImageAttachments.decode(attachment) ?: return@withContext null
      val size = imagePixelSize(bytes) ?: return@withContext null
      decodeImageBounded(bytes, DISPLAY_SIDE)?.let { ImageEditorSource(it, size) }
    }
  }

/** The source turned to the current rotation, redrawn only when that changes. */
@Composable
fun rememberRotated(source: ImageEditorSource, rotation: Int): ImageBitmap =
  remember(source, rotation) {
    if (rotation == 0) source.image else ImageEditRenderer.render(source.image, ImageEdits(rotation = rotation), drawMarks = false)
  }

/** The footer's message: the cut-marks warning when there is one, else the tool's hint. */
fun ImageEditorState.footerText(touch: Boolean): String {
  val outside = edits.marksOutsideCrop
  return when {
    outside == 1 -> "1 mark is outside the crop"
    outside > 1 -> "$outside marks are outside the crop"
    else -> tool.hint(touch)
  }
}

val ImageEditorState.isWarning: Boolean get() = edits.marksOutsideCrop > 0

/** The Crop tool's aspect menu. */
@Composable
fun CropAspectMenu(state: ImageEditorState, modifier: Modifier = Modifier) {
  MenuChip(
    "Aspect", state.aspect, CropAspect.entries.map { PickerOption(it, it.label) }, state::selectAspect, modifier, showsTitle = true,
  )
}

/** A mark's number, as drawn on the image. */
@Composable
fun MarkBadge(number: Int, modifier: Modifier = Modifier) {
  Box(modifier.size(22.dp).background(ImageEditRenderer.markColor, CircleShape), contentAlignment = Alignment.Center) {
    Text("$number", color = Color.White, style = argusFont(12, FontWeight.Bold))
  }
}

/** The numbered marks, each with its kind, a note and a remove button; a hint when there are none. */
@Composable
fun ImageMarkList(state: ImageEditorState, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val marks = state.edits.marks
  Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (marks.isEmpty()) {
      Text(
        "Add a pin, box or arrow to point the agent at a spot. Each gets a number and a note.",
        Modifier.padding(vertical = 8.dp), color = theme.textMuted, style = argusFont(13),
      )
    }
    marks.forEachIndexed { index, mark -> ImageMarkRow(state, index + 1, mark) }
  }
}

@Composable
private fun ImageMarkRow(state: ImageEditorState, number: Int, mark: ImageMark) {
  val theme = ArgusTheme.colors
  val outside = state.edits.isOutsideCrop(mark)
  Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    MarkBadge(number)
    Text(
      mark.kind.label, Modifier.width(44.dp),
      color = if (outside) theme.warning else theme.textSecondary, style = argusFont(13, FontWeight.Medium),
    )
    ThemedTextField(
      mark.note, { state.setNote(mark.id, it) }, "Note",
      Modifier.weight(1f).onFocusChanged { if (it.isFocused) state.noteFocused = true else if (state.noteFocused) state.noteFocused = false },
    )
    IconBtn(Icon.close, "Remove mark $number", size = 16.dp) { state.removeMark(mark.id) }
  }
}
