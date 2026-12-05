package dev.houwert.argus.ui.composer

import androidx.compose.runtime.Composable
import androidx.compose.runtime.NonRestartableComposable
import androidx.compose.runtime.collectAsState

/** The model's getters read these flows; collecting them is what recomposes a reader. */
@Composable
@NonRestartableComposable
internal fun ComposerModel.observe() {
  // Non-restartable, so the reads count against the caller's scope; reading the value is what subscribes.
  for (flow in observed) flow.collectAsState().value
}
