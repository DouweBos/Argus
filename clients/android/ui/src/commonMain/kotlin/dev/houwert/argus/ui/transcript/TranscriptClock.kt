package dev.houwert.argus.ui.transcript

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlinx.coroutines.delay

/** Epoch milliseconds, ticking each second while [live] (`TimelineView(.periodic)`); still otherwise. */
@Composable
internal fun rememberNow(live: Boolean): Double {
  var now by remember { mutableDoubleStateOf(System.currentTimeMillis().toDouble()) }
  LaunchedEffect(live) {
    now = System.currentTimeMillis().toDouble()
    while (live) {
      delay(1000 - System.currentTimeMillis() % 1000)
      now = System.currentTimeMillis().toDouble()
    }
  }
  return now
}

/** The local day and time zone, moving on at midnight so "Today" turns into "Yesterday" without a reload. */
@Composable
internal fun rememberToday(): Pair<LocalDate, ZoneId> {
  var today by remember { mutableStateOf(LocalDate.now() to ZoneId.systemDefault()) }
  LaunchedEffect(Unit) {
    while (true) {
      val now = ZonedDateTime.now()
      val midnight = now.toLocalDate().plusDays(1).atStartOfDay(now.zone)
      // At most a minute at a time: a sleeping device or a changed time zone shouldn't hold the old day.
      delay(Duration.between(now, midnight).toMillis().coerceIn(1, 60_000))
      val next = LocalDate.now() to ZoneId.systemDefault()
      if (next != today) today = next
    }
  }
  return today
}
