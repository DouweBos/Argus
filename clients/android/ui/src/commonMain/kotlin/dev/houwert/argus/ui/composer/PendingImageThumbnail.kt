package dev.houwert.argus.ui.composer

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.imageeditor.ImageEditFlatten
import dev.houwert.argus.ui.imageeditor.MarkBadge
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme

/** A pending image as it will go out (rotated, cropped, redacted), with its mark count. */
@Composable
fun PendingImageThumbnail(image: PendingImage, size: Dp, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val bitmap = remember(image.id, image.edits) { ImageEditFlatten.preview(image.attachment, image.edits, 240) }
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  val marks = image.edits.marks.size
  val label = if (marks == 0) "Attached image" else "Attached image, $marks mark${if (marks == 1) "" else "s"}"
  Box(modifier.size(size).semantics(mergeDescendants = true) { contentDescription = label }) {
    if (bitmap != null) {
      Image(bitmap, null, Modifier.size(size).clip(shape), contentScale = ContentScale.Crop)
    } else {
      Box(Modifier.size(size).clip(shape).background(theme.bgTertiary), contentAlignment = Alignment.Center) {
        Icon(Icon.image, null, Modifier.size(20.dp), tint = theme.textMuted)
      }
    }
    if (marks > 0) MarkBadge(marks, Modifier.align(Alignment.BottomStart).offset(x = (-4).dp, y = 4.dp))
  }
}
