package dev.houwert.argus.app.screens.files

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.files.SessionFilePaths
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.icons.FileTypeIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.platform.rememberFileSizeFormatter
import dev.houwert.argus.ui.theme.argusFont

/** A Word, Excel, PowerPoint, Keynote, Pages or Numbers file: no previewer here, so it opens read-only in an app that can show it. */
@Composable
internal fun OfficeFilePreview(path: String, bytes: ByteArray, actions: FileActions, onShown: () -> Unit) {
  val theme = ArgusTheme.colors
  val formatSize = rememberFileSizeFormatter()
  var failure by remember { mutableStateOf<String?>(null) }
  LaunchedEffect(Unit) { onShown() }
  Column(
    Modifier.fillMaxSize().padding(24.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    FileTypeIcon(path, size = 48.dp)
    Text(SessionFilePaths.fileName(path), color = theme.text, style = argusFont(16), textAlign = TextAlign.Center)
    Text(
      "${formatSize(bytes.size.toLong())} · This ${actions.deviceNoun} can't preview it here, but an installed app can open a read-only copy.",
      color = theme.textSecondary, style = argusFont(13), textAlign = TextAlign.Center,
    )
    Btn("Open With", hugs = true) {
      failure = actions.openWith(path, bytes)
    }
    failure?.let { Text(it, color = theme.error, style = argusFont(13), textAlign = TextAlign.Center) }
  }
}
