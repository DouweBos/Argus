package dev.houwert.argus.ui.imageeditor

import dev.houwert.argus.core.images.EditRect
import kotlin.math.abs
import kotlin.math.min

/** The crop frame's aspect menu. `ratio` is width over height in pixels; null is free, Original is the image's own. */
enum class CropAspect(val label: String, val ratio: Double?) {
  Free("Free", null),
  Original("Original", null),
  Square("1:1", 1.0),
  Wide("16:9", 16.0 / 9),
  Standard("4:3", 4.0 / 3),
  ;

  /** The ratio in fractions of an image `width` × `height` pixels; null when free. */
  fun fractionRatio(width: Int, height: Int): Double? = when (this) {
    Free -> null
    Original -> 1.0
    else -> ratio!! * height / width
  }
}

/** What a drag in the Crop tool grabbed. */
enum class CropHandle(val left: Boolean = false, val top: Boolean = false, val right: Boolean = false, val bottom: Boolean = false) {
  TopLeft(left = true, top = true),
  Top(top = true),
  TopRight(top = true, right = true),
  Right(right = true),
  BottomRight(right = true, bottom = true),
  Bottom(bottom = true),
  BottomLeft(left = true, bottom = true),
  Left(left = true),
  Move,
  ;

  val isCorner: Boolean get() = (left || right) && (top || bottom)
}

/** The crop frame's geometry, in fractions of the rotated image. */
object CropMath {
  /** The handle within [slop] (fractions on each axis) of `x, y`, corners first, then edges, then inside to move. */
  fun hit(crop: EditRect, x: Double, y: Double, slopX: Double, slopY: Double): CropHandle? {
    val nearLeft = abs(x - crop.x) <= slopX
    val nearRight = abs(x - crop.maxX) <= slopX
    val nearTop = abs(y - crop.y) <= slopY
    val nearBottom = abs(y - crop.maxY) <= slopY
    val withinX = x >= crop.x - slopX && x <= crop.maxX + slopX
    val withinY = y >= crop.y - slopY && y <= crop.maxY + slopY
    return when {
      nearLeft && nearTop -> CropHandle.TopLeft
      nearRight && nearTop -> CropHandle.TopRight
      nearRight && nearBottom -> CropHandle.BottomRight
      nearLeft && nearBottom -> CropHandle.BottomLeft
      nearTop && withinX -> CropHandle.Top
      nearBottom && withinX -> CropHandle.Bottom
      nearLeft && withinY -> CropHandle.Left
      nearRight && withinY -> CropHandle.Right
      crop.contains(x, y) -> CropHandle.Move
      else -> null
    }
  }

  /**
   * [start] dragged by `dx, dy` on [handle], kept inside the image; with a [ratio] (fractions)
   * the frame keeps it, the far corner or edge staying put.
   */
  fun drag(start: EditRect, handle: CropHandle, dx: Double, dy: Double, ratio: Double?): EditRect {
    if (handle == CropHandle.Move) {
      val x = (start.x + dx).coerceIn(0.0, 1 - start.width)
      val y = (start.y + dy).coerceIn(0.0, 1 - start.height)
      return start.copy(x = x, y = y)
    }
    var left = start.x
    var top = start.y
    var right = start.maxX
    var bottom = start.maxY
    if (handle.left) left = (left + dx).coerceIn(0.0, right)
    if (handle.right) right = (right + dx).coerceIn(left, 1.0)
    if (handle.top) top = (top + dy).coerceIn(0.0, bottom)
    if (handle.bottom) bottom = (bottom + dy).coerceIn(top, 1.0)
    if (ratio == null) return EditRect(left, top, right - left, bottom - top)

    var width = right - left
    var height = bottom - top
    if (handle.isCorner) {
      // The side that moved further leads; the other follows the ratio.
      if (width / ratio > height) height = width / ratio else width = height * ratio
    } else if (handle.left || handle.right) {
      height = width / ratio
    } else {
      width = height * ratio
    }
    // Room on the sides that can grow, anchored at the far corner or the centre of the far edge.
    val anchorX = when { handle.left -> start.maxX; handle.right -> start.x; else -> start.x + start.width / 2 }
    val anchorY = when { handle.top -> start.maxY; handle.bottom -> start.y; else -> start.y + start.height / 2 }
    val roomX = when { handle.left -> anchorX; handle.right -> 1 - anchorX; else -> 2 * min(anchorX, 1 - anchorX) }
    val roomY = when { handle.top -> anchorY; handle.bottom -> 1 - anchorY; else -> 2 * min(anchorY, 1 - anchorY) }
    val fit = min(1.0, min(roomX / width.coerceAtLeast(1e-9), roomY / height.coerceAtLeast(1e-9)))
    width *= fit
    height *= fit
    val x = when { handle.left -> anchorX - width; handle.right -> anchorX; else -> anchorX - width / 2 }
    val y = when { handle.top -> anchorY - height; handle.bottom -> anchorY; else -> anchorY - height / 2 }
    return EditRect(x, y, width, height)
  }

  /** The largest frame of [ratio] (fractions) centred in [within]. */
  fun fit(within: EditRect, ratio: Double): EditRect {
    var width = within.width
    var height = width / ratio
    if (height > within.height) {
      height = within.height
      width = height * ratio
    }
    return EditRect(within.x + (within.width - width) / 2, within.y + (within.height - height) / 2, width, height)
  }

  /** Whether the frame is at least `min` pixels a side on an image `width` × `height`. */
  fun isValid(crop: EditRect, width: Int, height: Int, min: Int): Boolean =
    crop.width * width >= min - 1e-6 && crop.height * height >= min - 1e-6

  /** A frame covering the whole image is no crop at all. */
  fun normalized(crop: EditRect?): EditRect? =
    crop?.takeUnless { it.x <= 1e-6 && it.y <= 1e-6 && it.maxX >= 1 - 1e-6 && it.maxY >= 1 - 1e-6 }
}
