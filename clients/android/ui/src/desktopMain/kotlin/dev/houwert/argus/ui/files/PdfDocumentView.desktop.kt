package dev.houwert.argus.ui.files

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isCtrlPressed
import androidx.compose.ui.input.pointer.isMetaPressed
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.rendering.ImageType
import org.apache.pdfbox.rendering.PDFRenderer

/** Rendered by PDFBox. Ctrl (or ⌘) with the wheel zooms; once zoomed, a sideways scroll pans. */
@Composable
actual fun PdfDocumentView(bytes: ByteArray, modifier: Modifier) {
  val opened by produceState<Result<PdfPages>?>(null, bytes) {
    value = withContext(PdfPages.thread) { runCatching { PdfPages.open(bytes) } }
  }
  val pages = opened?.getOrNull()
  DisposableEffect(pages) { onDispose { pages?.close() } }
  when {
    opened == null -> Loading("Opening PDF", modifier)
    pages == null -> EmptyState(Icon.warning, "Can't show this PDF", modifier, body = "It may be damaged or password protected.")
    else -> Pages(pages, modifier)
  }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun Pages(pages: PdfPages, modifier: Modifier) {
  val theme = ArgusTheme.colors
  val list = rememberLazyListState()
  var scale by remember(pages) { mutableFloatStateOf(1f) }
  var offsetX by remember(pages) { mutableFloatStateOf(0f) }
  BoxWithConstraints(modifier.fillMaxSize().clipToBounds().background(theme.bg)) {
    val widthPx = with(LocalDensity.current) { maxWidth.roundToPx() }
    LazyColumn(
      Modifier.fillMaxSize()
        .onPointerEvent(PointerEventType.Scroll) { event ->
          val change = event.changes.firstOrNull() ?: return@onPointerEvent
          val zooming = event.keyboardModifiers.isCtrlPressed || event.keyboardModifiers.isMetaPressed
          when {
            zooming -> {
              scale = zoomed(scale, change.scrollDelta.y)
              val limit = widthPx * (scale - 1f) / 2f
              offsetX = offsetX.coerceIn(-limit, limit)
              change.consume()
            }
            scale > 1f && change.scrollDelta.x != 0f -> {
              val limit = widthPx * (scale - 1f) / 2f
              offsetX = (offsetX - change.scrollDelta.x * 40f).coerceIn(-limit, limit)
            }
          }
        }
        .graphicsLayer {
          scaleX = scale
          scaleY = scale
          translationX = offsetX
        },
      state = list,
      contentPadding = PaddingValues(12.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      itemsIndexed(pages.sizes) { index, size ->
        Page(pages, index, size.first / size.second, widthPx)
      }
    }
    PageIndicator(list, pages.count, Modifier.align(Alignment.TopCenter).padding(top = 8.dp))
  }
}

/** One wheel notch is 10%; the same 1–5× range as the phone's pinch. */
internal fun zoomed(scale: Float, wheelDelta: Float): Float = (scale * (1f - wheelDelta * 0.1f)).coerceIn(1f, 5f)

@Composable
private fun Page(pages: PdfPages, index: Int, aspect: Float, widthPx: Int) {
  // Twice the column's width, so zooming to 2× stays sharp; capped to keep each page's bitmap small.
  val renderWidth = (widthPx * 2).coerceIn(1, 2048)
  val bitmap by produceState(pages.cached(index, renderWidth), pages, index, renderWidth) {
    if (value == null) value = withContext(PdfPages.thread) { runCatching { pages.render(index, renderWidth) }.getOrNull() }
  }
  Box(Modifier.fillMaxWidth().aspectRatio(aspect.coerceIn(0.1f, 10f)).background(Color.White)) {
    bitmap?.let { Image(it, "Page ${index + 1}", Modifier.fillMaxSize(), contentScale = ContentScale.Fit) }
  }
}

@Composable
private fun PageIndicator(list: LazyListState, count: Int, modifier: Modifier) {
  val theme = ArgusTheme.colors
  val page by remember(list) {
    derivedStateOf {
      val visible = list.layoutInfo.visibleItemsInfo
      val first = visible.firstOrNull()
      if (first != null && first.offset + first.size / 2 < 0 && visible.size > 1) visible[1].index + 1 else list.firstVisibleItemIndex + 1
    }
  }
  Text(
    "$page of $count",
    modifier.background(theme.surface.copy(alpha = 0.92f), CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
    color = theme.textSecondary, style = argusFont(12),
  )
}

/** An open PDF: its page sizes, and pages rendered on demand. Touch it only on [thread]. */
private class PdfPages(private val document: PDDocument) {
  private val renderer = PDFRenderer(document)
  val count = document.numberOfPages
  /** Width × height in points, as shown (after the page's rotation). */
  val sizes: List<Pair<Float, Float>> = (0 until count).map { index ->
    val page = document.getPage(index)
    val box = page.cropBox
    if (page.rotation % 180 != 0) box.height to box.width else box.width to box.height
  }
  private val bitmaps = BitmapCache(CACHE_BYTES)
  @Volatile private var closed = false

  fun cached(index: Int, width: Int): ImageBitmap? = bitmaps[index to width]

  fun render(index: Int, width: Int): ImageBitmap? {
    if (closed) return null
    val (pageWidth, _) = sizes[index]
    val image = renderer.renderImage(index, width / pageWidth.coerceAtLeast(1f), ImageType.RGB).toComposeImageBitmap()
    bitmaps.put(index to width, image)
    return image
  }

  fun close() {
    if (closed) return
    closed = true
    // Behind any render still queued on the same thread.
    CoroutineScope(thread).launch {
      runCatching { document.close() }
      bitmaps.clear()
    }
  }

  companion object {
    private const val CACHE_BYTES = 48L * 1024 * 1024

    /** PDFBox documents aren't thread-safe, so every call runs here. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val thread = Dispatchers.IO.limitedParallelism(1)

    fun open(bytes: ByteArray): PdfPages = PdfPages(Loader.loadPDF(bytes))
  }
}

/** Least recently used pages go first once the bitmaps pass [limit] bytes. */
private class BitmapCache(private val limit: Long) {
  private val entries = LinkedHashMap<Pair<Int, Int>, ImageBitmap>(16, 0.75f, true)
  private var bytes = 0L

  @Synchronized operator fun get(key: Pair<Int, Int>): ImageBitmap? = entries[key]

  @Synchronized fun put(key: Pair<Int, Int>, image: ImageBitmap) {
    entries.put(key, image)?.let { bytes -= it.byteSize }
    bytes += image.byteSize
    val iterator = entries.entries.iterator()
    while (bytes > limit && entries.size > 1 && iterator.hasNext()) {
      bytes -= iterator.next().value.byteSize
      iterator.remove()
    }
  }

  @Synchronized fun clear() {
    entries.clear()
    bytes = 0
  }

  private val ImageBitmap.byteSize get() = width.toLong() * height * 4
}
