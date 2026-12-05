package dev.houwert.argus.ui.devices

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.kit.media.MediaMessage

/**
 * Feeds one stream into a [DeviceVideoView]: a device's H.264 through the platform's decoder, a
 * browser's JPEGs straight to a bitmap. Call [receive] on the main thread.
 */
expect class DeviceVideoHandle() {
  fun receive(message: MediaMessage)

  /** Stop decoding for good; the handle is unusable after this. */
  fun release()
}

/** A live device's picture, filling [modifier]'s bounds: the decoded stream, or the browser's latest JPEG. */
@Composable
expect fun DeviceVideoView(handle: DeviceVideoHandle, modifier: Modifier = Modifier, onFirstFrame: () -> Unit = {})
