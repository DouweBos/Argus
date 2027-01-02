package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.argusFont
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.core.images.ChatImageState
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.platform.fullScreenDialogProperties

/** The image on screen at its fitted size, paging across its set with the arrows or the arrow keys; zoom, Save and Share come with the desktop shell. */
@Composable
actual fun ImageViewerOverlay(viewer: ImageViewerState, host: HostStore, onAction: (ImageViewerAction) -> Unit) {
  viewer.file?.let {
    FileViewerDialog(it, host, viewer::dismiss, onAction)
    return
  }
  val id = viewer.current ?: return
  val ref = remember(viewer.agentKey, id) { host.chatImages.ref(viewer.agentKey, id) }
  val shown = rememberShownImage(host.chatImages, viewer.agentKey, ref)
  val image = shown.bitmap
  val focus = remember { FocusRequester() }
  val paged = viewer.imageIds.size > 1
  Dialog(viewer::dismiss, fullScreenDialogProperties()) {
    Box(
      Modifier.fillMaxSize().background(Color.Black)
        .focusRequester(focus).focusable()
        .onPreviewKeyEvent { event ->
          if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
          when (event.key) {
            Key.DirectionLeft -> viewer.previous()
            Key.DirectionRight -> viewer.next()
            Key.Escape -> true.also { viewer.dismiss() }
            else -> false
          }
        },
      contentAlignment = Alignment.Center,
    ) {
      if (image != null) {
        Image(image, "Image", Modifier.fillMaxSize().padding(horizontal = 64.dp, vertical = 48.dp), contentScale = ContentScale.Fit)
      } else if (shown.state is ChatImageState.Unavailable) {
        Text("Image not available", color = Color.White)
      } else if (shown.state is ChatImageState.Failed) {
        TextButton({ host.chatImages.retry(viewer.agentKey, ref) }) { Text("Couldn't load image. Retry", color = Color.White) }
      } else {
        CircularProgressIndicator(Modifier.size(24.dp), color = Color.White, strokeWidth = 2.dp)
      }
      if (paged) {
        IconBtn(Icon.chevronLeft, "Previous image", Modifier.align(Alignment.CenterStart).padding(12.dp), size = 28.dp, tint = Color.White) { viewer.previous() }
        IconBtn(Icon.chevronRight, "Next image", Modifier.align(Alignment.CenterEnd).padding(12.dp), size = 28.dp, tint = Color.White) { viewer.next() }
      }
      viewer.positionLabel?.let {
        Text(it, Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp), color = Color.White.copy(alpha = 0.7f), style = argusFont(12))
      }
      TextButton(viewer::dismiss, Modifier.align(Alignment.TopEnd).padding(8.dp)) { Text("Close", color = Color.White) }
    }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
  }
}
