package dev.houwert.argus.ui.transcript

import androidx.collection.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.ChatImage
import dev.houwert.argus.core.images.ChatImageCache
import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.core.images.ChatImageState
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Decoded images by cache key, so a recycled row doesn't decode again. */
private object DecodedImages {
  private val cache = object : LruCache<String, ImageBitmap>(48 * 1024 * 1024) {
    override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
  }

  fun cached(key: String): ImageBitmap? = cache.get(key)

  suspend fun decode(key: String, image: ChatImage): ImageBitmap? = cached(key) ?: withContext(Dispatchers.Default) {
    dev.houwert.argus.ui.platform.decodeImage(image.bytes)?.also { cache.put(key, it) }
  }
}

/** A transcript image's state and decoded bitmap; asks for it while shown, and again after memory let it go. */
internal class ShownImage(val state: ChatImageState, val bitmap: ImageBitmap?)

@Composable
internal fun rememberShownImage(cache: ChatImageCache, agentKey: String, ref: ChatImageRef): ShownImage {
  val key = cache.key(agentKey, ref)
  val state by remember(cache, key, ref.imageId) { cache.state(agentKey, ref) }.collectAsState()
  val loaded = (state as? ChatImageState.Loaded)?.image
  // A local file's bitmap is kept per version, so a changed file decodes afresh; the old one shows meanwhile.
  val decodedKey = loaded?.version?.let { "$key@$it" } ?: key
  val bitmap by produceState(DecodedImages.cached(decodedKey), decodedKey, loaded) {
    DecodedImages.cached(decodedKey)?.let {
      value = it
      return@produceState
    }
    if (loaded != null) {
      val decoded = DecodedImages.decode(decodedKey, loaded)
      if (decoded == null) cache.markUndecodable(agentKey, ref) else value = decoded
    }
  }
  val idle = state is ChatImageState.Idle && bitmap == null
  LaunchedEffect(key, idle) { if (idle) cache.load(agentKey, ref) }
  // Shown again: a file an agent pointed at may have changed since.
  LaunchedEffect(key) { if (ref.localPath != null) cache.revalidate(agentKey, ref) }
  // A file gone since shows as gone, not as the bitmap it last had.
  return ShownImage(state, bitmap.takeIf { state !is ChatImageState.Unavailable })
}

/**
 * A transcript image, fetched when it's shown and cached by sha256. [siblings] is the set it belongs
 * to (the message's attachments, or a tool result's images, or a message's local files), so opening
 * one pages across them. [label] is its accessibility label, an agent's alt text.
 */
@Composable
fun TranscriptImage(
  ref: ChatImageRef,
  modifier: Modifier = Modifier,
  siblings: List<ChatImageRef>? = null,
  maxHeight: Dp = 220.dp,
  label: String? = null,
) {
  val env = transcriptEnvironment
  val cache = env.host.chatImages
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  val shown = rememberShownImage(cache, env.agentKey, ref)
  val image = shown.bitmap
  if (image != null) {
    val aspect = if (image.height > 0) image.width.toFloat() / image.height else 1f
    // Capped in width too, so it measures as wide as it draws.
    Image(
      image, label?.takeIf { it.isNotBlank() } ?: "Open image",
      modifier
        .sizeIn(maxWidth = maxHeight * aspect, maxHeight = maxHeight)
        .clip(shape)
        .argusClickable(rememberInteraction(), shape = shape, label = "Open image") {
          openImageViewer(env.imageViewer, cache, env.agentKey, siblings ?: listOf(ref), ref)
        },
      contentScale = ContentScale.Fit,
    )
  } else {
    val frame = when (shown.state) {
      is ChatImageState.Failed -> ImageFrameState.Failed
      ChatImageState.Unavailable -> ImageFrameState.Unavailable
      else -> ImageFrameState.Loading
    }
    TranscriptImageFrame(ref, maxHeight, modifier, frame) { cache.retry(env.agentKey, ref) }
  }
}

/** The viewer at [ref], paging across [group]; registered first, so the viewer resolves each page's id. */
internal fun openImageViewer(viewer: ImageViewerState, cache: ChatImageCache, agentKey: String, group: List<ChatImageRef>, ref: ChatImageRef) {
  cache.register(agentKey, group)
  val ids = group.map { it.imageId }
  viewer.present(agentKey, ids, ids.indexOf(ref.imageId).coerceAtLeast(0))
}

/** By id alone: an attachment this device seeded, or an image from before references. */
@Composable
fun TranscriptImage(imageId: String, modifier: Modifier = Modifier, siblings: List<String>? = null, maxHeight: Dp = 220.dp) {
  TranscriptImage(ChatImageRef(imageId), modifier, siblings?.map(::ChatImageRef), maxHeight)
}

/** What a transcript image's frame holds until it draws. */
internal enum class ImageFrameState { Loading, Failed, Unavailable }

/**
 * The image's place before it arrives: at its aspect ratio when the computer said its size (80 dp
 * tall when not), a spinner while loading, the failure with Retry, or "Image not available" without
 * it for a file the computer won't serve. Never changes size between them.
 */
@Composable
internal fun TranscriptImageFrame(ref: ChatImageRef, maxHeight: Dp, modifier: Modifier = Modifier, state: ImageFrameState, onRetry: () -> Unit) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  val aspect = ref.aspectRatio
  val frame = if (aspect != null) {
    // Laid out as the image will be: its pixel size, capped at the place's height.
    val height = with(LocalDensity.current) { minOf(maxHeight, ref.height!!.toDp()) }
    modifier.widthIn(max = height * aspect).aspectRatio(aspect)
  } else {
    modifier.size(width = maxHeight, height = minOf(80.dp, maxHeight))
  }
  Box(frame.clip(shape).background(theme.bgHover), contentAlignment = Alignment.Center) {
    if (state == ImageFrameState.Loading) {
      CircularProgressIndicator(Modifier.size(16.dp), color = theme.textMuted, strokeWidth = 2.dp)
    } else {
      val unavailable = state == ImageFrameState.Unavailable
      Column(
        Modifier.padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
      ) {
        Icon(ArgusIcon.warning, null, Modifier.size(16.dp), tint = theme.warning)
        Text(
          if (unavailable) "Image not available" else "Couldn't load image",
          color = theme.textSecondary, style = argusFont(11), textAlign = TextAlign.Center, maxLines = 2,
        )
        if (!unavailable) Btn("Retry", tone = ButtonTone.Secondary, small = true, hugs = true, onClick = onRetry)
      }
    }
  }
}
