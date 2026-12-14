package dev.houwert.argus.ui.imageeditor

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.PaintingStyle
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import dev.houwert.argus.ui.platform.drawCenteredLabel
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** Badge and line sizes that scale with the sent image's shorter side, so a mark reads the same on a phone capture and a 5K screenshot. */
class MarkMetrics(val radius: Float, val line: Float) {
  companion object {
    fun forImage(width: Float, height: Float): MarkMetrics {
      val side = min(width, height)
      return MarkMetrics(max(10f, side * 0.022f), max(2f, side * 0.004f))
    }
  }
}

/** Draws an image's edits: the whole result for sending, or parts of it for the editor's canvas. */
object ImageEditRenderer {
  /** Marks and strokes in one colour that stands out on most screenshots, the same in both themes. */
  val markColor = Color(0xFFFF2D55)

  /**
   * [source] rotated, redacted and cropped, then, with [drawMarks], strokes and marks drawn on.
   * Any resolution works: the edits are fractions.
   */
  fun render(source: ImageBitmap, edits: ImageEdits, drawMarks: Boolean): ImageBitmap {
    val (rw, rh) = edits.rotatedSize(source.width, source.height)
    val crop = pixelRect(edits.visibleRect, rw, rh)
    val out = ImageBitmap(crop.width.roundToInt(), crop.height.roundToInt())
    val canvas = Canvas(out)
    canvas.translate(-crop.left, -crop.top)
    drawRotated(canvas, source, edits.rotation)
    val toPixels = { x: Double, y: Double -> Offset((x * rw).toFloat(), (y * rh).toFloat()) }
    drawRedactions(canvas, edits.redactions, toPixels)
    if (drawMarks) {
      val metrics = MarkMetrics.forImage(crop.width, crop.height)
      drawStrokes(canvas, edits.strokes, metrics, toPixels)
      drawMarks(canvas, edits.marks, metrics, toPixels)
    }
    return out
  }

  /** A fraction rect in whole pixels of a `width` × `height` image, at least one pixel a side. */
  fun pixelRect(rect: EditRect, width: Int, height: Int): Rect {
    val left = (rect.x * width).roundToInt().coerceIn(0, width - 1)
    val top = (rect.y * height).roundToInt().coerceIn(0, height - 1)
    val right = (rect.maxX * width).roundToInt().coerceIn(left + 1, width)
    val bottom = (rect.maxY * height).roundToInt().coerceIn(top + 1, height)
    return Rect(left.toFloat(), top.toFloat(), right.toFloat(), bottom.toFloat())
  }

  /** [rotation] degrees counter-clockwise, its top-left at the origin. */
  fun drawRotated(canvas: Canvas, source: ImageBitmap, rotation: Int) {
    val w = source.width.toFloat()
    val h = source.height.toFloat()
    canvas.save()
    when (rotation) {
      90 -> { canvas.translate(0f, w); canvas.rotate(-90f) }
      180 -> { canvas.translate(w, h); canvas.rotate(180f) }
      270 -> { canvas.translate(h, 0f); canvas.rotate(90f) }
    }
    canvas.drawImage(source, Offset.Zero, Paint().apply { filterQuality = androidx.compose.ui.graphics.FilterQuality.High })
    canvas.restore()
  }

  fun drawRedactions(canvas: Canvas, redactions: List<EditRect>, at: (Double, Double) -> Offset, color: Color = Color.Black) {
    val paint = Paint().apply { this.color = color }
    for (rect in redactions) {
      val r = rect.normalized()
      canvas.drawRect(Rect(at(r.x, r.y), at(r.maxX, r.maxY)), paint)
    }
  }

  fun drawStrokes(canvas: Canvas, strokes: List<ImageStroke>, metrics: MarkMetrics, at: (Double, Double) -> Offset, alpha: Float = 1f) {
    val paint = linePaint(metrics, alpha)
    for (stroke in strokes) {
      val points = stroke.points.map { at(it.x, it.y) }
      if (points.isEmpty()) continue
      val path = Path().apply {
        moveTo(points[0].x, points[0].y)
        // A lone point still shows as a dot under the round cap.
        if (points.size == 1) lineTo(points[0].x + 0.01f, points[0].y)
        for (point in points.drop(1)) lineTo(point.x, point.y)
      }
      canvas.drawPath(path, paint)
    }
  }

  /** Boxes and arrows first, then every badge, so a number is never under a line. */
  fun drawMarks(canvas: Canvas, marks: List<ImageMark>, metrics: MarkMetrics, at: (Double, Double) -> Offset, alpha: Float = 1f) {
    val line = linePaint(metrics, alpha)
    for (mark in marks) {
      when (mark.kind) {
        ImageMarkKind.Box -> {
          val r = EditRect(mark.x, mark.y, mark.width, mark.height).normalized()
          val inset = metrics.line / 2
          val rect = Rect(at(r.x, r.y), at(r.maxX, r.maxY))
          canvas.drawRect(Rect(rect.left + inset, rect.top + inset, rect.right - inset, rect.bottom - inset), line)
        }
        ImageMarkKind.Arrow -> drawArrow(canvas, at(mark.x, mark.y), at(mark.x + mark.width, mark.y + mark.height), metrics, line, alpha)
        ImageMarkKind.Pin -> Unit
      }
    }
    marks.forEachIndexed { index, mark -> drawBadge(canvas, index + 1, at(mark.badge.x, mark.badge.y), metrics, alpha) }
  }

  fun drawBadge(canvas: Canvas, number: Int, center: Offset, metrics: MarkMetrics, alpha: Float = 1f) {
    canvas.drawCircle(center, metrics.radius, Paint().apply { color = markColor.copy(alpha = alpha) })
    canvas.drawCircle(
      center, metrics.radius,
      Paint().apply {
        color = Color.White.copy(alpha = alpha)
        style = PaintingStyle.Stroke
        strokeWidth = max(1.5f, metrics.radius * 0.14f)
      },
    )
    drawCenteredLabel(canvas, "$number", center.x, center.y, metrics.radius * 1.1f)
  }

  private fun drawArrow(canvas: Canvas, tail: Offset, head: Offset, metrics: MarkMetrics, line: Paint, alpha: Float) {
    val length = hypot(head.x - tail.x, head.y - tail.y)
    if (length <= 0f) return
    val angle = atan2(head.y - tail.y, head.x - tail.x)
    val tip = min(length, max(metrics.line * 5, metrics.radius * 1.2f))
    val spread = 0.45f
    // The shaft stops at the head's base, so its square end never pokes through the point.
    val base = Offset(head.x - cos(angle) * tip * 0.8f, head.y - sin(angle) * tip * 0.8f)
    canvas.drawLine(tail, base, line)
    val path = Path().apply {
      moveTo(head.x, head.y)
      lineTo(head.x - cos(angle - spread) * tip, head.y - sin(angle - spread) * tip)
      lineTo(head.x - cos(angle + spread) * tip, head.y - sin(angle + spread) * tip)
      close()
    }
    canvas.drawPath(path, Paint().apply { color = markColor.copy(alpha = alpha) })
  }

  private fun linePaint(metrics: MarkMetrics, alpha: Float) = Paint().apply {
    color = markColor.copy(alpha = alpha)
    style = PaintingStyle.Stroke
    strokeWidth = metrics.line
    strokeCap = StrokeCap.Round
    strokeJoin = StrokeJoin.Round
    isAntiAlias = true
  }
}
