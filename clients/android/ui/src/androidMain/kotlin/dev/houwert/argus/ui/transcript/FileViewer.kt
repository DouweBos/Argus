package dev.houwert.argus.ui.transcript

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.platform.decodeImage
import dev.houwert.argus.ui.theme.argusFont
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A linked image or video from the worktree, fitted on the media canvas; tap outside to close. */
@Composable
internal fun FileViewerDialog(file: ViewerFile, host: HostStore, onClose: () -> Unit, onAction: (ImageViewerAction) -> Unit) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val load = rememberViewerFileBytes(host, file)
  // The share provider serves it, and VideoView plays it from there.
  val cached by produceState<File?>(null, load) {
    value = (load as? ViewerFileLoad.Loaded)?.let { writeShared(context, file, it.bytes) }
  }
  LaunchedEffect(file) { onAction(ImageViewerAction.OpenFile) }

  Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    Box(
      Modifier.fillMaxSize().background(Color.Black).pointerInput(file) { detectTapGestures(onTap = { onClose() }) },
      contentAlignment = Alignment.Center,
    ) {
      when (load) {
        ViewerFileLoad.Loading -> Spinner()
        is ViewerFileLoad.Failed -> Message(load.message)
        is ViewerFileLoad.Loaded -> when (file.kind) {
          ViewerFile.Kind.Image -> FileImage(load.bytes)
          ViewerFile.Kind.Video -> cached?.let { VideoPlayer(Uri.fromFile(it)) } ?: Spinner()
        }
      }
      Row(
        Modifier.align(Alignment.TopCenter).fillMaxWidth().safeDrawingPadding().padding(8.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        cached?.let { shared ->
          IconBtn(Icon.share, "Share", tint = Color.White) {
            scope.launch { if (share(context, shared, file.mediaType)) onAction(ImageViewerAction.Share) }
          }
        }
        Spacer(Modifier.weight(1f))
        IconBtn(Icon.close, "Close", tint = Color.White, onClick = onClose)
      }
    }
  }
}

@Composable
private fun FileImage(bytes: ByteArray) {
  // Outer null while decoding; inner null for formats this Android can't read (TIFF, HEIC before 9).
  val decoded by produceState<Result<ImageBitmap?>?>(null, bytes) {
    value = Result.success(withContext(Dispatchers.Default) { decodeImage(bytes) })
  }
  val result = decoded
  val image = result?.getOrNull()
  when {
    result == null -> Spinner()
    image == null -> Message("This image can't be shown here")
    else -> Image(image, null, Modifier.fillMaxSize().padding(16.dp), contentScale = ContentScale.Fit)
  }
}

/** A video still on this device, such as one attached in the composer, playing on the media canvas. */
@Composable
fun LocalVideoViewerDialog(source: Uri, onClose: () -> Unit) {
  Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    Box(
      Modifier.fillMaxSize().background(Color.Black).pointerInput(source) { detectTapGestures(onTap = { onClose() }) },
      contentAlignment = Alignment.Center,
    ) {
      VideoPlayer(source)
      Row(Modifier.align(Alignment.TopCenter).fillMaxWidth().safeDrawingPadding().padding(8.dp)) {
        Spacer(Modifier.weight(1f))
        IconBtn(Icon.close, "Close", tint = Color.White, onClick = onClose)
      }
    }
  }
}

@Composable
private fun VideoPlayer(source: Uri) {
  var failed by remember(source) { mutableStateOf(false) }
  if (failed) {
    Message("This video can't be played here")
    return
  }
  AndroidView(
    factory = { context ->
      VideoView(context).apply {
        val controls = MediaController(context)
        controls.setAnchorView(this)
        setMediaController(controls)
        setOnPreparedListener { start() }
        setOnErrorListener { _, _, _ ->
          failed = true
          true
        }
        setVideoURI(source)
      }
    },
    onRelease = { it.stopPlayback() },
  )
}

@Composable
private fun Spinner() = CircularProgressIndicator(Modifier.size(24.dp), color = Color.White, strokeWidth = 2.dp)

@Composable
private fun Message(text: String) =
  Text(text, Modifier.padding(32.dp), color = Color.White.copy(alpha = 0.8f), style = argusFont(14), textAlign = TextAlign.Center)

private suspend fun writeShared(context: Context, file: ViewerFile, bytes: ByteArray): File? = withContext(Dispatchers.IO) {
  runCatching { SharedImageProvider.directory(context).resolve(file.name).apply { writeBytes(bytes) } }.getOrNull()
}

private fun share(context: Context, file: File, mediaType: String): Boolean = runCatching {
  val send = Intent(Intent.ACTION_SEND).setType(mediaType).putExtra(Intent.EXTRA_STREAM, SharedImageProvider.uri(context, file))
    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
  context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  true
}.getOrDefault(false)
