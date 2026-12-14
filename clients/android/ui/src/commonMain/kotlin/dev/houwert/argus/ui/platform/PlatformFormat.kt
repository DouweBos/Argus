package dev.houwert.argus.ui.platform

import androidx.compose.runtime.Composable

/** "1.2 MB": a byte count the way the platform's own file sizes read. */
@Composable
expect fun rememberFileSizeFormatter(): (Long) -> String

/** The system's own 12/24-hour setting where it has one apart from the locale (Android); null follows the locale. */
@Composable
expect fun rememberUses24HourClock(): Boolean?
