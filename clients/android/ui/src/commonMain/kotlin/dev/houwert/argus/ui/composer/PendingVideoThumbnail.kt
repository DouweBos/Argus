package dev.houwert.argus.ui.composer

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.platform.decodeImage
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A pending file as the strip shows it: a video thumbnail when it has a frame, otherwise its file chip. */
@Composable
fun PendingAttachmentChip(file: PendingFile, onPlay: ((PendingFile) -> Unit)?, size: Dp = 56.dp) {
  if (!file.showsVideo) return PendingFileChip(file)
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  PendingVideoThumbnail(
    file, size,
    if (onPlay == null) Modifier else Modifier.argusClickable(interaction, shape = shape, label = "Play Video") { onPlay(file) },
  )
}

/**
 * A pending video: its first frame square-cropped, a play badge and its length. Badge colours are
 * the media canvas's, over a frame of any colour, not the theme's.
 */
@Composable
fun PendingVideoThumbnail(file: PendingFile, size: Dp, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  val frame = remember(file.video) { file.video?.let { decodeImage(it.thumbnail) } }
  val duration = file.video?.durationSeconds?.let(PendingFile::formatDuration)
  val label = buildString {
    append("Attached video ${file.name}")
    duration?.let { append(", $it") }
    if (file.isUploading) append(", uploading")
  }
  Box(modifier.size(size).clip(shape).background(theme.bgTertiary).semantics(mergeDescendants = true) { contentDescription = label }) {
    frame?.let { Image(it, null, Modifier.size(size), contentScale = ContentScale.Crop) }
    Box(Modifier.align(Alignment.Center).size(22.dp).background(scrim, CircleShape), contentAlignment = Alignment.Center) {
      if (file.isUploading) {
        CircularProgressIndicator(Modifier.size(12.dp), color = Color.White, strokeWidth = 1.5.dp)
      } else {
        Icon(Icon.play, null, Modifier.size(14.dp), tint = Color.White)
      }
    }
    duration?.let {
      Text(
        it,
        Modifier.align(Alignment.BottomEnd).padding(3.dp).background(scrim, RoundedCornerShape(3.dp)).padding(horizontal = 3.dp),
        color = Color.White, style = argusFont(9), maxLines = 1,
      )
    }
  }
}

private val scrim = Color.Black.copy(alpha = 0.55f)
