package dev.houwert.argus.core.images

import java.util.UUID
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** A rect in fractions (0…1, top-left origin) of the rotated, uncropped image. */
@Serializable
data class EditRect(val x: Double, val y: Double, val width: Double, val height: Double) {
  val maxX: Double get() = x + width
  val maxY: Double get() = y + height

  fun contains(px: Double, py: Double) = px >= x && px <= maxX && py >= y && py <= maxY

  /** Positive width and height, whichever corner it was dragged from. */
  fun normalized(): EditRect =
    EditRect(minOf(x, x + width), minOf(y, y + height), kotlin.math.abs(width), kotlin.math.abs(height))

  fun clampedToUnit(): EditRect {
    val left = x.coerceIn(0.0, 1.0)
    val top = y.coerceIn(0.0, 1.0)
    return EditRect(left, top, (maxX.coerceIn(0.0, 1.0) - left).coerceAtLeast(0.0), (maxY.coerceIn(0.0, 1.0) - top).coerceAtLeast(0.0))
  }

  companion object {
    val full = EditRect(0.0, 0.0, 1.0, 1.0)

    fun between(ax: Double, ay: Double, bx: Double, by: Double) = EditRect(ax, ay, bx - ax, by - ay).normalized()
  }
}

@Serializable
data class EditPoint(val x: Double, val y: Double)

@Serializable
enum class ImageMarkKind {
  @SerialName("pin") Pin,
  @SerialName("box") Box,
  @SerialName("arrow") Arrow;

  /** How the note line names it. */
  val label: String get() = when (this) { Pin -> "Pin"; Box -> "Box"; Arrow -> "Arrow" }
}

/**
 * A numbered mark with a note for the agent. A pin is the point `x, y`; a box its rect; an arrow
 * runs from its tail `x, y` to its head `x + width, y + height`.
 */
@Serializable
data class ImageMark(
  val kind: ImageMarkKind,
  val x: Double,
  val y: Double,
  val width: Double = 0.0,
  val height: Double = 0.0,
  val note: String = "",
  val id: String = UUID.randomUUID().toString(),
) {
  val trimmedNote: String get() = note.trim()

  /** Where its numbered badge sits: a pin's point, a box's top-left, an arrow's tail. */
  val badge: EditPoint get() = if (kind == ImageMarkKind.Box) EditPoint(minOf(x, x + width), minOf(y, y + height)) else EditPoint(x, y)
}

@Serializable
data class ImageStroke(val points: List<EditPoint>, val id: String = UUID.randomUUID().toString())

/**
 * One image's edits, applied on send in the order rotate, redact, crop, draw. Coordinates are
 * fractions of the rotated, uncropped image, so the crop can change without moving anything;
 * nothing is baked into the attachment until it goes out.
 */
@Serializable
data class ImageEdits(
  /** Counter-clockwise: 0, 90, 180 or 270. */
  val rotation: Int = 0,
  val crop: EditRect? = null,
  val marks: List<ImageMark> = emptyList(),
  val strokes: List<ImageStroke> = emptyList(),
  val redactions: List<EditRect> = emptyList(),
) {
  val isEmpty: Boolean get() = rotation == 0 && crop == null && marks.isEmpty() && strokes.isEmpty() && redactions.isEmpty()

  /** What the canvas shows outside the Crop tool, and what is sent. */
  val visibleRect: EditRect get() = crop ?: EditRect.full

  /** A mark whose badge falls outside the crop: dropped on Done. */
  fun isOutsideCrop(mark: ImageMark): Boolean {
    val crop = crop ?: return false
    return !crop.contains(mark.badge.x, mark.badge.y)
  }

  val marksOutsideCrop: Int get() = marks.count(::isOutsideCrop)

  /** What Done keeps: the marks outside the crop go. */
  fun committed(): ImageEdits = if (marksOutsideCrop == 0) this else copy(marks = marks.filterNot(::isOutsideCrop))

  /** 90° counter-clockwise, the crop and everything drawn turning with the image. */
  fun rotatedLeft(): ImageEdits = ImageEdits(
    rotation = (rotation + 90) % 360,
    crop = crop?.let(::rotateRect),
    marks = marks.map { mark ->
      when (mark.kind) {
        ImageMarkKind.Pin -> mark.copy(x = mark.y, y = 1 - mark.x)
        ImageMarkKind.Box -> rotateRect(EditRect(mark.x, mark.y, mark.width, mark.height)).let {
          mark.copy(x = it.x, y = it.y, width = it.width, height = it.height)
        }
        // The tail and head each turn: (x, y) → (y, 1 − x).
        ImageMarkKind.Arrow -> mark.copy(x = mark.y, y = 1 - mark.x, width = mark.height, height = -mark.width)
      }
    },
    strokes = strokes.map { stroke -> stroke.copy(points = stroke.points.map { EditPoint(it.y, 1 - it.x) }) },
    redactions = redactions.map(::rotateRect),
  )

  /** The rotated image's size in pixels, for an original of `width` × `height`. */
  fun rotatedSize(width: Int, height: Int): Pair<Int, Int> = if (rotation % 180 == 0) width to height else height to width

  private fun rotateRect(rect: EditRect): EditRect {
    val r = rect.normalized()
    return EditRect(r.y, 1 - r.maxX, r.height, r.width)
  }

  companion object {
    /** A crop narrower or shorter than this many pixels snaps back. */
    const val MIN_CROP_PIXELS = 16

    /** A box, arrow, stroke or redaction shorter than this many pixels is a slip, not a mark. */
    const val MIN_DRAG_PIXELS = 6
  }
}

/** The numbered list that goes out after the message. */
object ImageEditNotes {
  /**
   * `index` is the image's place among the message's attachments; null for an image with no
   * numbered marks (a crop, rotation, strokes or redactions alone send no notes).
   */
  fun notes(marks: List<ImageMark>, index: Int): String? {
    if (marks.isEmpty()) return null
    val lines = marks.mapIndexed { offset, mark ->
      val note = mark.trimmedNote
      if (note.isEmpty()) "${offset + 1}. ${mark.kind.label}" else "${offset + 1}. ${mark.kind.label}: $note"
    }
    return (listOf("[Annotated image $index: the numbers below are drawn on it]") + lines).joinToString("\n")
  }
}

/** Undo and redo over whole edits; a note's typing replaces the current state without a step of its own. */
class ImageEditHistory(initial: ImageEdits) {
  var current: ImageEdits = initial
    private set
  private val undoStack = ArrayDeque<ImageEdits>()
  private val redoStack = ArrayDeque<ImageEdits>()

  val canUndo: Boolean get() = undoStack.isNotEmpty()
  val canRedo: Boolean get() = redoStack.isNotEmpty()

  fun apply(next: ImageEdits) {
    if (next == current) return
    undoStack.addLast(current)
    redoStack.clear()
    current = next
  }

  /** In place, no undo step: a note being typed keeps its own text undo. */
  fun replace(next: ImageEdits) {
    current = next
  }

  fun undo() {
    val previous = undoStack.removeLastOrNull() ?: return
    redoStack.addLast(current)
    current = previous
  }

  fun redo() {
    val next = redoStack.removeLastOrNull() ?: return
    undoStack.addLast(current)
    current = next
  }
}
