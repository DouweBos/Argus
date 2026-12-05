package dev.houwert.argus.ui.platform

import androidx.compose.runtime.Composable

/** "1.2 MB": a byte count the way the platform's own file sizes read. */
@Composable
expect fun rememberFileSizeFormatter(): (Long) -> String
