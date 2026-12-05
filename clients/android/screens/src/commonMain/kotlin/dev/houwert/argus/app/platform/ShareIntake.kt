package dev.houwert.argus.app.platform

import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What another app shared into Argus: the composer's opening draft and its images. */
data class SharedItems(val draft: String, val images: List<RemoteImageAttachment>, val hasLink: Boolean, val hasText: Boolean) {
  val isEmpty: Boolean get() = draft.isBlank() && images.isEmpty()
}

/**
 * Shared items waiting for the new-agent composer, which picks the computer and project as it
 * always does and takes them as its draft with [take]. The platform's share target [offer]s them.
 */
object ShareIntake {
  private val _pending = MutableStateFlow<SharedItems?>(null)
  /** A share waiting for the composer, so it can show it before taking it. */
  val pending: StateFlow<SharedItems?> = _pending.asStateFlow()

  /** The composer takes the shared items once, as its opening draft. */
  fun take(): SharedItems? = _pending.value.also { _pending.value = null }

  fun offer(items: SharedItems) {
    _pending.value = items
  }
}
