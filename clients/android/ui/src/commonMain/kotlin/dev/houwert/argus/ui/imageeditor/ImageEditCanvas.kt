package dev.houwert.argus.ui.imageeditor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.EditPoint
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.images.ImageStroke
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The image under edit, scaled to fit and never past its own size, drawing with the current
 * tool. [display] is the rotated, uncropped image at any resolution; with [zoomable] two fingers
 * pinch and pan while one always draws. [inset] keeps the image off the edges while gestures
 * still reach them.
 */
@Composable
fun ImageEditCanvas(state: ImageEditorState, display: ImageBitmap, zoomable: Boolean, modifier: Modifier = Modifier, inset: Dp = 0.dp) {
  val density = LocalDensity.current
  BoxWithConstraints(modifier) {
    val region = state.visibleRegion
    val regionWidth = region.width * state.rotatedWidth
    val regionHeight = region.height * state.rotatedHeight
    val insetPx = with(density) { inset.toPx() }
    val maxWidth = constraints.maxWidth.toFloat()
    val maxHeight = constraints.maxHeight.toFloat()
    val fit = min(1.0, min((maxWidth - 2 * insetPx) / regionWidth, (maxHeight - 2 * insetPx) / regionHeight)).coerceAtLeast(0.0)
    val viewWidth = (regionWidth * fit).toFloat().coerceAtLeast(1f)
    val viewHeight = (regionHeight * fit).toFloat().coerceAtLeast(1f)
    // The image is centred; gestures cover the whole area, so a handle on its edge can be grabbed from outside it.
    val origin = Offset((maxWidth - viewWidth) / 2, (maxHeight - viewHeight) / 2)
    var zoom by remember { mutableFloatStateOf(1f) }
    var pan by remember { mutableStateOf(Offset.Zero) }
    // A new region (cropping, rotating) starts unzoomed.
    LaunchedEffect(region, state.edits.rotation) { zoom = 1f; pan = Offset.Zero }

    fun toFraction(local: Offset) =
      EditPoint(region.x + local.x / viewWidth * region.width, region.y + local.y / viewHeight * region.height)
    val slopPx = with(density) { (if (zoomable) 22.dp else 8.dp).toPx() } / zoom

    Box(
      Modifier.fillMaxSize()
        .semantics { contentDescription = "Image being edited, ${state.tool.label} tool" }
        .pointerInput(state, region, viewWidth, viewHeight, zoomable, origin) {
          awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            fun local(position: Offset) = (position - origin - pan) / zoom
            val slop = EditPoint(slopPx / viewWidth * region.width, slopPx / viewHeight * region.height)
            state.begin(toFraction(local(down.position)), slop)
            var drawing = true
            var last = down.position
            while (true) {
              val event = awaitPointerEvent()
              val pressed = event.changes.filter { it.pressed }
              if (pressed.isEmpty()) break
              if (zoomable && pressed.size >= 2) {
                if (drawing) state.cancel()
                drawing = false
                val centroid = event.calculateCentroid() - origin
                val next = (zoom * event.calculateZoom()).coerceIn(1f, 6f)
                val moved = centroid - (centroid - pan) * (next / zoom) + event.calculatePan()
                zoom = next
                pan = Offset(
                  moved.x.coerceIn(viewWidth * (1 - zoom), 0f),
                  moved.y.coerceIn(viewHeight * (1 - zoom), 0f),
                )
                event.changes.forEach { it.consume() }
              } else if (drawing) {
                val change = event.changes.firstOrNull { it.id == down.id } ?: pressed.first()
                last = change.position
                state.move(toFraction(local(last)))
                change.consume()
              }
            }
            if (drawing) state.end(toFraction(local(last)), viewWidth * zoom, viewHeight * zoom)
          }
        },
      contentAlignment = Alignment.Center,
    ) {
      with(density) {
        Box(Modifier.size(viewWidth.toDp(), viewHeight.toDp()).clipToBounds()) {
          Canvas(
            Modifier.fillMaxSize().graphicsLayer {
              scaleX = zoom
              scaleY = zoom
              translationX = pan.x
              translationY = pan.y
              transformOrigin = TransformOrigin(0f, 0f)
            },
          ) {
            drawEdits(state, display, region, density.density)
          }
        }
      }
    }
  }
}

private fun DrawScope.drawEdits(state: ImageEditorState, display: ImageBitmap, region: EditRect, dp: Float) {
  val edits = state.edits
  val cropping = state.tool == ImageEditTool.Crop
  fun at(x: Double, y: Double) = Offset(
    ((x - region.x) / region.width * size.width).toFloat(),
    ((y - region.y) / region.height * size.height).toFloat(),
  )
  drawImage(
    display,
    srcOffset = IntOffset((region.x * display.width).roundToInt(), (region.y * display.height).roundToInt()),
    srcSize = IntSize(
      (region.width * display.width).roundToInt().coerceIn(1, display.width),
      (region.height * display.height).roundToInt().coerceIn(1, display.height),
    ),
    dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()),
  )
  // As the sent image will look, scaled to the view, never too small to read.
  val sent = edits.visibleRect
  val toView = size.width / (region.width * state.rotatedWidth).toFloat()
  val image = MarkMetrics.forImage((sent.width * state.rotatedWidth).toFloat(), (sent.height * state.rotatedHeight).toFloat())
  val metrics = MarkMetrics(max(image.radius * toView, 9 * dp), max(image.line * toView, 1.5f * dp))
  // Shown dimmed and out of reach while the frame is being placed.
  val alpha = if (cropping) 0.4f else 1f
  val draft = state.draft
  drawIntoCanvas { canvas ->
    ImageEditRenderer.drawRedactions(canvas, edits.redactions, ::at, Color.Black.copy(alpha = alpha))
    if (draft is EditDraft.Shape && draft.tool == ImageEditTool.Redact) {
      ImageEditRenderer.drawRedactions(canvas, listOf(EditRect.between(draft.start.x, draft.start.y, draft.end.x, draft.end.y)), ::at)
    }
    val strokes = if (draft is EditDraft.Stroke) edits.strokes + ImageStroke(draft.points, id = "draft") else edits.strokes
    ImageEditRenderer.drawStrokes(canvas, strokes, metrics, ::at, alpha)
    val marks = when {
      draft is EditDraft.Shape && draft.tool == ImageEditTool.Box -> edits.marks + EditRect.between(draft.start.x, draft.start.y, draft.end.x, draft.end.y).let {
        ImageMark(ImageMarkKind.Box, it.x, it.y, it.width, it.height, id = "draft")
      }
      draft is EditDraft.Shape && draft.tool == ImageEditTool.Arrow ->
        edits.marks + ImageMark(ImageMarkKind.Arrow, draft.start.x, draft.start.y, draft.end.x - draft.start.x, draft.end.y - draft.start.y, id = "draft")
      else -> edits.marks
    }
    ImageEditRenderer.drawMarks(canvas, marks, metrics, ::at, alpha)
  }
  if (cropping) drawCropFrame(Rect(at(sent.x, sent.y), at(sent.maxX, sent.maxY)), dp)
}

/** The whole image dimmed outside the frame, with corner and edge handles. */
private fun DrawScope.drawCropFrame(frame: Rect, dp: Float) {
  val shade = Color.Black.copy(alpha = 0.55f)
  drawRect(shade, Offset.Zero, Size(size.width, frame.top))
  drawRect(shade, Offset(0f, frame.bottom), Size(size.width, size.height - frame.bottom))
  drawRect(shade, Offset(0f, frame.top), Size(frame.left, frame.height))
  drawRect(shade, Offset(frame.right, frame.top), Size(size.width - frame.right, frame.height))
  drawRect(Color.White, frame.topLeft, frame.size, style = Stroke(1.5f * dp))
  // Thirds, to line things up.
  val guide = Color.White.copy(alpha = 0.35f)
  for (i in 1..2) {
    val x = frame.left + frame.width * i / 3
    val y = frame.top + frame.height * i / 3
    drawLine(guide, Offset(x, frame.top), Offset(x, frame.bottom), 1f * dp)
    drawLine(guide, Offset(frame.left, y), Offset(frame.right, y), 1f * dp)
  }
  val arm = min(18 * dp, min(frame.width, frame.height) / 2)
  val weight = 4 * dp
  val corners = listOf(
    frame.topLeft to Offset(1f, 1f), frame.topRight to Offset(-1f, 1f),
    frame.bottomLeft to Offset(1f, -1f), frame.bottomRight to Offset(-1f, -1f),
  )
  for ((corner, direction) in corners) {
    drawLine(Color.White, corner, corner + Offset(arm * direction.x, 0f), weight)
    drawLine(Color.White, corner, corner + Offset(0f, arm * direction.y), weight)
  }
  val edge = min(arm, 12 * dp)
  val center = frame.center
  drawLine(Color.White, Offset(center.x - edge, frame.top), Offset(center.x + edge, frame.top), weight)
  drawLine(Color.White, Offset(center.x - edge, frame.bottom), Offset(center.x + edge, frame.bottom), weight)
  drawLine(Color.White, Offset(frame.left, center.y - edge), Offset(frame.left, center.y + edge), weight)
  drawLine(Color.White, Offset(frame.right, center.y - edge), Offset(frame.right, center.y + edge), weight)
}
