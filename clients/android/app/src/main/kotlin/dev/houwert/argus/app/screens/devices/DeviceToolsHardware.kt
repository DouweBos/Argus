package dev.houwert.argus.app.screens.devices

import android.content.ContentValues
import android.content.Context
import android.graphics.BitmapFactory
import android.provider.MediaStore
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.devices.DeviceToolsModel
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Lock/power, volume and a screenshot saved to Photos. */
@Composable
internal fun HardwareGroup(model: DeviceToolsModel) {
  val scope = rememberCoroutineScope()
  val context = LocalContext.current
  val screenshot by model.screenshot.collectAsState()
  val capturing by model.capturing.collectAsState()
  var saved by remember(screenshot) { mutableStateOf<Boolean?>(null) }
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)

  SettingsGroup(title = "Hardware") {
    SettingsRow("Buttons", stacked = true) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        model.hardwareButtons.forEach { (id, label) ->
          Btn(label, tone = ButtonTone.Secondary, small = true, hugs = true) { scope.launch { model.press(id) } }
        }
      }
    }
    val bitmap = remember(screenshot) { screenshot?.let { BitmapFactory.decodeByteArray(it, 0, it.size) } }
    SettingsRow("Screenshot", stacked = bitmap != null) {
      val take = if (capturing) "Taking" else if (bitmap == null) "Take" else "Take Again"
      val takeButton = @Composable {
        Btn(take, tone = ButtonTone.Secondary, small = true, hugs = true, busy = capturing, enabled = !capturing) {
          scope.launch { model.takeScreenshot() }
        }
      }
      if (bitmap == null) {
        takeButton()
      } else {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
          Image(
            bitmap.asImageBitmap(), "Device screenshot",
            Modifier.heightIn(max = 160.dp).clip(shape).border(1.dp, ArgusTheme.colors.border, shape),
          )
          Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val label = when (saved) { true -> "Saved"; false -> "Couldn't Save"; null -> "Save to Photos" }
            Btn(label, tone = ButtonTone.Secondary, small = true, hugs = true, enabled = saved != true) {
              scope.launch { saved = screenshot?.let { saveToPhotos(context, it) } ?: false }
            }
            takeButton()
          }
        }
      }
    }
  }
}

/** Writes the PNG to Pictures/Argus; no storage permission needed from Android 10. */
private suspend fun saveToPhotos(context: Context, png: ByteArray): Boolean = withContext(Dispatchers.IO) {
  val values = ContentValues().apply {
    put(MediaStore.Images.Media.DISPLAY_NAME, "Argus device ${System.currentTimeMillis()}.png")
    put(MediaStore.Images.Media.MIME_TYPE, "image/png")
    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Argus")
  }
  val resolver = context.contentResolver
  val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
  runCatching { resolver.openOutputStream(uri)?.use { it.write(png) } != null }.getOrDefault(false)
}
