package dev.houwert.argus.ui.platform

import android.text.format.Formatter
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext

@Composable
actual fun rememberFileSizeFormatter(): (Long) -> String {
  val context = LocalContext.current
  return remember(context) { { bytes -> Formatter.formatShortFileSize(context, bytes) } }
}

@Composable
actual fun rememberUses24HourClock(): Boolean? = android.text.format.DateFormat.is24HourFormat(LocalContext.current)
