package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.loadImage
import dev.houwert.argus.ui.platform.fullScreenDialogProperties

/** The image on screen at its fitted size; paging, zoom, Save and Share come with the desktop shell. */
@Composable
actual fun ImageViewerOverlay(viewer: ImageViewerState, host: HostStore, onAction: (ImageViewerAction) -> Unit) {
  viewer.file?.let {
    FileViewerDialog(it, host, viewer::dismiss, onAction)
    return
  }
  val id = viewer.current ?: return
  val uri = rememberCachedImage(host, viewer.agentKey, id).value
  val image = rememberDecoded(uri)
  LaunchedEffect(viewer.agentKey, id) { host.loadImage(viewer.agentKey, id) }
  Dialog(viewer::dismiss, fullScreenDialogProperties()) {
    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
      if (image != null) Image(image, "Image", Modifier.fillMaxSize().padding(24.dp), contentScale = ContentScale.Fit)
      TextButton(viewer::dismiss, Modifier.align(Alignment.TopEnd).padding(8.dp)) { Text("Close", color = Color.White) }
    }
  }
}
