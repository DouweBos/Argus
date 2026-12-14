package dev.houwert.argus.ui.imageeditor

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEditHistory
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import kotlin.math.abs
import kotlin.math.max

/** The editor's tools, in the segmented control's order; `key` selects one on the desktop. */
enum class ImageEditTool(val label: String, val key: Char) {
  Crop("Crop", 'C'),
  Pin("Pin", 'P'),
  Box("Box", 'B'),
  Arrow("Arrow", 'A'),
  Draw("Draw", 'D'),
  Redact("Redact", 'R'),
  ;

  fun hint(touch: Boolean): String = when (this) {
    Crop -> "Drag the frame's corners or edges, or drag inside it to move it"
    Pin -> if (touch) "Tap to drop a numbered pin" else "Click to drop a numbered pin"
    Box -> "Drag to draw a numbered box"
    Arrow -> "Drag from the arrow's tail to what it points at"
    Draw -> "Drag to draw freehand"
    Redact -> "Drag over anything the agent shouldn't see"
  }
}

/** A shape being dragged out, in fractions of the rotated image, before it is let go. */
sealed interface EditDraft {
  data class Shape(val tool: ImageEditTool, val start: EditPoint, val end: EditPoint) : EditDraft
  data class Stroke(val points: List<EditPoint>) : EditDraft
  data class Crop(val handle: CropHandle, val start: EditRect, val origin: EditPoint) : EditDraft
}

/**
 * One image's editing session: the tool, the undoable edits and the shape being dragged.
 * `width` × `height` is the original image in pixels.
 */
class ImageEditorState(initial: ImageEdits, private val width: Int, private val height: Int) {
  private val history = ImageEditHistory(initial)

  var edits by mutableStateOf(initial)
    private set
  var tool by mutableStateOf(ImageEditTool.Pin)
  var aspect by mutableStateOf(CropAspect.Free)
    private set
  var draft by mutableStateOf<EditDraft?>(null)
    private set
  var canUndo by mutableStateOf(false)
    private set
  var canRedo by mutableStateOf(false)
    private set

  /** A note has focus, so typed letters and undo belong to it. */
  var noteFocused by mutableStateOf(false)

  val rotatedWidth: Int get() = edits.rotatedSize(width, height).first
  val rotatedHeight: Int get() = edits.rotatedSize(width, height).second

  val hasEdits: Boolean get() = !edits.isEmpty

  /** What Done keeps. */
  fun result(): ImageEdits = edits.committed()

  fun rotateLeft() = apply(edits.rotatedLeft())

  fun undo() {
    history.undo()
    sync()
  }

  fun redo() {
    history.redo()
    sync()
  }

  fun clearAll() = apply(ImageEdits())

  fun removeMark(id: String) = apply(edits.copy(marks = edits.marks.filterNot { it.id == id }))

  fun setNote(id: String, note: String) {
    history.replace(edits.copy(marks = edits.marks.map { if (it.id == id) it.copy(note = note) else it }))
    sync()
  }

  fun resetCrop() {
    aspect = CropAspect.Free
    apply(edits.copy(crop = null))
  }

  fun selectAspect(next: CropAspect) {
    aspect = next
    val ratio = next.fractionRatio(rotatedWidth, rotatedHeight) ?: return
    apply(edits.copy(crop = CropMath.normalized(CropMath.fit(edits.visibleRect, ratio))))
  }

  // Gestures, in fractions of the rotated image; `pixels` converts a fraction distance to view pixels.

  fun begin(point: EditPoint, slop: EditPoint) {
    draft = when (tool) {
      ImageEditTool.Crop -> {
        val crop = edits.visibleRect
        CropMath.hit(crop, point.x, point.y, slop.x, slop.y)?.let { EditDraft.Crop(it, crop, point) }
      }
      ImageEditTool.Pin -> null
      ImageEditTool.Draw -> EditDraft.Stroke(listOf(clamp(point)))
      else -> clamp(point).let { EditDraft.Shape(tool, it, it) }
    }
  }

  fun move(point: EditPoint) {
    when (val current = draft) {
      is EditDraft.Shape -> draft = current.copy(end = clamp(point))
      is EditDraft.Stroke -> draft = current.copy(points = current.points + clamp(point))
      is EditDraft.Crop -> {
        val ratio = aspect.fractionRatio(rotatedWidth, rotatedHeight)
        val moved = CropMath.drag(current.start, current.handle, point.x - current.origin.x, point.y - current.origin.y, ratio)
        // Live, without an undo step; the step is taken on release.
        history.replace(edits.copy(crop = moved))
        sync()
      }
      null -> Unit
    }
  }

  fun cancel() {
    (draft as? EditDraft.Crop)?.let {
      history.replace(edits.copy(crop = CropMath.normalized(it.start)))
      sync()
    }
    draft = null
  }

  /** Let go at `point`; [viewWidth] × [viewHeight] is the visible region's size on screen, for the slip check. */
  fun end(point: EditPoint, viewWidth: Float, viewHeight: Float) {
    val current = draft
    draft = null
    val region = visibleRegion
    fun pixels(dx: Double, dy: Double) = max(abs(dx) / region.width * viewWidth, abs(dy) / region.height * viewHeight)
    when (current) {
      null -> if (tool == ImageEditTool.Pin && region.contains(point.x, point.y)) {
        apply(edits.copy(marks = edits.marks + ImageMark(ImageMarkKind.Pin, point.x, point.y)))
      }
      is EditDraft.Shape -> {
        val (start, end) = current.start to current.end
        if (pixels(end.x - start.x, end.y - start.y) < ImageEdits.MIN_DRAG_PIXELS) return
        val rect = EditRect.between(start.x, start.y, end.x, end.y)
        apply(
          when (current.tool) {
            ImageEditTool.Box -> edits.copy(marks = edits.marks + ImageMark(ImageMarkKind.Box, rect.x, rect.y, rect.width, rect.height))
            ImageEditTool.Arrow -> edits.copy(
              marks = edits.marks + ImageMark(ImageMarkKind.Arrow, start.x, start.y, end.x - start.x, end.y - start.y),
            )
            else -> edits.copy(redactions = edits.redactions + rect)
          },
        )
      }
      is EditDraft.Stroke -> {
        val xs = current.points.map { it.x }
        val ys = current.points.map { it.y }
        if (pixels(xs.max() - xs.min(), ys.max() - ys.min()) < ImageEdits.MIN_DRAG_PIXELS) return
        apply(edits.copy(strokes = edits.strokes + ImageStroke(current.points)))
      }
      is EditDraft.Crop -> {
        val valid = CropMath.isValid(edits.visibleRect, rotatedWidth, rotatedHeight, ImageEdits.MIN_CROP_PIXELS)
        val final = CropMath.normalized(if (valid) edits.visibleRect else current.start)
        // Back to where the drag began, so the undo step spans the whole drag.
        history.replace(edits.copy(crop = CropMath.normalized(current.start)))
        apply(edits.copy(crop = final))
      }
    }
  }

  /** What the canvas shows: the whole image while cropping, the crop otherwise. */
  val visibleRegion: EditRect get() = if (tool == ImageEditTool.Crop) EditRect.full else edits.visibleRect

  private fun clamp(point: EditPoint): EditPoint {
    val region = visibleRegion
    return EditPoint(point.x.coerceIn(region.x, region.maxX), point.y.coerceIn(region.y, region.maxY))
  }

  private fun apply(next: ImageEdits) {
    history.apply(next)
    sync()
  }

  private fun sync() {
    edits = history.current
    canUndo = history.canUndo
    canRedo = history.canRedo
  }
}
