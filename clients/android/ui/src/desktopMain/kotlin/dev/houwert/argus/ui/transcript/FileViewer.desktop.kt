package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.platform.decodeImage
import dev.houwert.argus.ui.platform.fullScreenDialogProperties
import dev.houwert.argus.ui.theme.argusFont
import java.awt.Desktop
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A linked image fitted on the media canvas; videos offer the system player instead. Click outside to close. */
@Composable
internal fun FileViewerDialog(file: ViewerFile, host: HostStore, onClose: () -> Unit, onAction: (ImageViewerAction) -> Unit) {
  val load = rememberViewerFileBytes(host, file)
  val scope = rememberCoroutineScope()
  LaunchedEffect(file) { onAction(ImageViewerAction.OpenFile) }
  Dialog(onClose, fullScreenDialogProperties()) {
    Box(
      Modifier.fillMaxSize().background(Color.Black).pointerInput(file) { detectTapGestures(onTap = { onClose() }) },
      contentAlignment = Alignment.Center,
    ) {
      when (load) {
        ViewerFileLoad.Loading -> CircularProgressIndicator(Modifier.size(24.dp), color = Color.White, strokeWidth = 2.dp)
        is ViewerFileLoad.Failed -> Message(load.message)
        is ViewerFileLoad.Loaded -> when (file.kind) {
          ViewerFile.Kind.Image -> FileImage(load.bytes)
          ViewerFile.Kind.Video -> Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Message("Video playback isn't supported here")
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.OPEN)) {
              TextButton({ scope.launch { openExternally(file, load.bytes) } }) { Text("Open in Default App", color = Color.White) }
            }
          }
        }
      }
      TextButton(onClose, Modifier.align(Alignment.TopEnd).padding(8.dp)) { Text("Close", color = Color.White) }
    }
  }
}

@Composable
private fun FileImage(bytes: ByteArray) {
  // Outer null while decoding; inner null for formats Skia can't read (HEIC, TIFF).
  val decoded by produceState<Result<ImageBitmap?>?>(null, bytes) {
    value = Result.success(withContext(Dispatchers.Default) { decodeImage(bytes) })
  }
  val result = decoded
  val image = result?.getOrNull()
  when {
    result == null -> CircularProgressIndicator(Modifier.size(24.dp), color = Color.White, strokeWidth = 2.dp)
    image == null -> Message("This image can't be shown here")
    else -> Image(image, "Image", Modifier.fillMaxSize().padding(24.dp), contentScale = ContentScale.Fit)
  }
}

@Composable
private fun Message(text: String) =
  Text(text, Modifier.padding(32.dp), color = Color.White.copy(alpha = 0.8f), style = argusFont(14), textAlign = TextAlign.Center)

/** The host may be another machine, so play a local copy. */
private suspend fun openExternally(file: ViewerFile, bytes: ByteArray) = withContext(Dispatchers.IO) {
  runCatching {
    val dir = Files.createTempDirectory("argus-viewer").toFile().apply { deleteOnExit() }
    val copy = File(dir, file.name).apply {
      writeBytes(bytes)
      deleteOnExit()
    }
    Desktop.getDesktop().open(copy)
  }
}
