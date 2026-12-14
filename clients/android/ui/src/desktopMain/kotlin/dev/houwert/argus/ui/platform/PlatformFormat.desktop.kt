package dev.houwert.argus.ui.platform

import androidx.compose.runtime.Composable

@Composable
actual fun rememberFileSizeFormatter(): (Long) -> String = ::shortFileSize

/** Decimal units, one decimal under 100, as Windows Explorer, GNOME Files and Android show them. */
internal fun shortFileSize(bytes: Long): String {
  if (bytes < 1000) return "$bytes B"
  var value = bytes.toDouble()
  for (unit in listOf("kB", "MB", "GB", "TB")) {
    value /= 1000
    if (value < 1000 || unit == "TB") return if (value < 100) "%.1f %s".format(value, unit).replace(".0 ", " ") else "%.0f %s".format(value, unit)
  }
  return "$bytes B"
}

@Composable
actual fun rememberUses24HourClock(): Boolean? = null
