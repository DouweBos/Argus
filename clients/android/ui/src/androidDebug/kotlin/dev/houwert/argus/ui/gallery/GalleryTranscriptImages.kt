package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import dev.houwert.argus.ui.transcript.TranscriptImage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

internal val IMAGE_STORIES = listOf("transcript/image-loading", "transcript/image-failed")

private const val LOADING_SHA = "1111111111111111111111111111111111111111111111111111111111111111"
private const val FAILED_SHA = "2222222222222222222222222222222222222222222222222222222222222222"

/** `transcript/image-loading` and `transcript/image-failed`: a screenshot and an attachment whose bytes never come, or never can. */
@Composable
internal fun TranscriptImageStories(id: String? = null) {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember { HostStore(scope).apply { attach(ImageGalleryBackend) } }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  val env = remember(host) { TranscriptEnvironment(host, "gallery-images", scope = scope) }
  CompositionLocalProvider(LocalTranscript provides env) {
    for ((story, sha) in listOf(IMAGE_STORIES[0] to LOADING_SHA, IMAGE_STORIES[1] to FAILED_SHA)) {
      if (id != null && id != story) continue
      Story(if (sha == LOADING_SHA) "Image loading" else "Image failed") {
        // A phone screenshot as a tool result, then two attachments: one sized, one from a computer that didn't say.
        TranscriptImage(ChatImageRef("shot", "image/png", sha, 412_000, 1179, 2556), maxHeight = 220.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          TranscriptImage(ChatImageRef("wide", "image/png", sha, 98_000, 1600, 900), maxHeight = 140.dp)
          TranscriptImage(ChatImageRef("unsized", "image/png", sha), maxHeight = 140.dp)
        }
      }
    }
  }
}

/** Holds a loading image forever and times a failed one out. */
private object ImageGalleryBackend : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R {
    if (command == Methods.AgentsChatImage && (params as MethodsTypes.AgentsChatImageParams).sha256 == LOADING_SHA) awaitCancellation()
    throw TransportException.TimedOut()
  }

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit
}
