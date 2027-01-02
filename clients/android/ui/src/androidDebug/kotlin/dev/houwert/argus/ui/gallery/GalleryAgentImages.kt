package dev.houwert.argus.ui.gallery

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.GatewayErrorPayload
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.LocalImageChunk
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import dev.houwert.argus.ui.transcript.TranscriptMessageView
import java.io.ByteArrayOutputStream
import java.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

internal val AGENT_IMAGE_STORIES = listOf("transcript/agent-image-loaded", "transcript/agent-image-loading", "transcript/agent-image-unavailable")

private const val SHOTS = "/Users/ada/.argus/worktrees/luma-argus-worktrees/slot-03/shots"

/** An agent's reply with an image line between its text: drawn, still coming, and one the computer won't serve. */
@Composable
internal fun AgentImageStories(id: String? = null) {
  val scope = remember { CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate) }
  val host = remember { HostStore(scope).apply { attach(AgentImageGalleryBackend) } }
  DisposableEffect(Unit) { onDispose { scope.cancel() } }
  val env = remember(host) { TranscriptEnvironment(host, "gallery-agent-images", scope = scope) }
  val stories = listOf(
    Triple(AGENT_IMAGE_STORIES[0], "Agent image loaded", "![Login, before]($SHOTS/login-before.png) ![Login, after]($SHOTS/login-after.png)"),
    Triple(AGENT_IMAGE_STORIES[1], "Agent image loading", "![Login, after]($SHOTS/loading/login-after.png)"),
    Triple(AGENT_IMAGE_STORIES[2], "Agent image not available", "![Login, after](/etc/missing/login-after.png)"),
  )
  CompositionLocalProvider(LocalTranscript provides env) {
    for ((story, title, line) in stories) {
      if (id != null && id != story) continue
      Story(title) {
        TranscriptMessageView(
          RemoteMessage(
            story, RemoteMessageRole.assistant,
            listOf("The sign-in button no longer hides behind the keyboard. Here it is on the Pixel 9:\n\n$line\n\nI also moved **Forgot password** under the field, as in the design."),
            emptyList(),
          ),
        )
      }
    }
  }
}

/** Serves two drawn screenshots, holds a `loading` path forever and refuses anything else. */
private object AgentImageGalleryBackend : HostBackend {
  override val kind = HostBackendKind.Gateway

  private val before by lazy { screenshot(overlapping = true) }
  private val after by lazy { screenshot(overlapping = false) }

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R {
    if (command != Methods.AgentsLocalImage) throw TransportException.TimedOut()
    val path = (params as MethodsTypes.AgentsLocalImageParams).path
    if ("/loading/" in path) awaitCancellation()
    val bytes = when {
      !path.startsWith(SHOTS) -> throw TransportException.Gateway(GatewayErrorPayload("not_found", "outside_roots"))
      path.endsWith("before.png") -> before
      else -> after
    }
    return LocalImageChunk(Base64.getEncoder().encodeToString(bytes), "image/png", bytes.size.toLong(), 0, "v1") as R
  }

  override suspend fun subscribe(agentId: String, on: Boolean) = Unit

  override suspend fun disconnect() = Unit

  /** A phone sign-in screen, the button under the keyboard or clear of it. */
  private fun screenshot(overlapping: Boolean): ByteArray {
    val bitmap = Bitmap.createBitmap(270, 540, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    canvas.drawColor(0xFFF4F1EA.toInt())
    paint.color = 0xFF1F2937.toInt()
    canvas.drawRoundRect(RectF(24f, 70f, 170f, 92f), 6f, 6f, paint)
    paint.color = 0xFFFFFFFF.toInt()
    for (top in listOf(130f, 190f)) canvas.drawRoundRect(RectF(24f, top, 246f, top + 44f), 10f, 10f, paint)
    paint.color = 0xFF9CA3AF.toInt()
    canvas.drawRoundRect(RectF(24f, 244f, 120f, 256f), 4f, 4f, paint)
    paint.color = 0xFFD1D5DB.toInt()
    canvas.drawRect(0f, 340f, 270f, 540f, paint)
    paint.color = 0xFF4F46E5.toInt()
    val buttonTop = if (overlapping) 360f else 280f
    canvas.drawRoundRect(RectF(24f, buttonTop, 246f, buttonTop + 44f), 22f, 22f, paint)
    return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
  }
}
