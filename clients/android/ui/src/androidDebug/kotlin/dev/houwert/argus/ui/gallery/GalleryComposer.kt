package dev.houwert.argus.ui.gallery

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.EditRect
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.core.images.ImageMark
import dev.houwert.argus.core.images.ImageMarkKind
import dev.houwert.argus.core.stores.SideQuestion
import dev.houwert.argus.kit.protocol.generated.AgentStopReason
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.PreferenceKey
import dev.houwert.argus.kit.storage.Preferences
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.composer.ChatInputView
import dev.houwert.argus.ui.composer.ComposerModel
import dev.houwert.argus.ui.composer.ModelPickerPanel
import dev.houwert.argus.ui.composer.ModelPickerPanelWidth
import dev.houwert.argus.ui.components.floatingSurface
import androidx.compose.foundation.layout.width
import dev.houwert.argus.ui.composer.ComposerScope
import dev.houwert.argus.ui.composer.ComposerStarter
import dev.houwert.argus.ui.composer.DraftAttachments
import dev.houwert.argus.ui.composer.ImageAttachments
import dev.houwert.argus.ui.composer.LimitHandoffCard
import dev.houwert.argus.ui.composer.PickedFile
import dev.houwert.argus.ui.composer.SideQuestionPanel
import dev.houwert.argus.ui.composer.VideoPreview
import dev.houwert.argus.ui.composer.attachFiles
import dev.houwert.argus.ui.composer.reply
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.ui.composer.rememberRecognizerDictation
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer

/** Stories for the Composer page. */
@Composable
internal fun ComposerGalleryPage() {
  val theme = ArgusTheme.colors
  Story("Empty") { ComposerStory(GalleryComposerHost(talked = false)) }
  Story("Typing a command") { ComposerStory(GalleryComposerHost(), draft = "/re") }
  Story("Mentioning a file") { ComposerStory(GalleryComposerHost(), draft = "Look at @app") }
  TeammateMentionPickerStory()
  Story("Two images and a file") {
    val images = remember(theme) { listOf(swatch(theme.accent.toArgb(), theme.success.toArgb()), swatch(theme.warning.toArgb(), theme.error.toArgb())) }
    ComposerStory(GalleryComposerHost(), draft = "Why does the header overflow here?", images = images, withFile = true)
  }
  Story("Video, files and an image") {
    val images = remember(theme) { listOf(swatch(theme.accent.toArgb(), theme.success.toArgb())) }
    val files = remember {
      listOf(
        PickedFile("checkout-flicker.mov", 6_200_000, VideoPreview(videoFrame(), 83.0)) { ByteArray(0) },
        PickedFile("corrupt-recording.mp4", 2_400_000) { ByteArray(0) },
        PickedFile("design-review.pdf", 482_000) { ByteArray(0) },
      )
    }
    ComposerStory(GalleryComposerHost(), draft = "The total flickers when the coupon applies", images = images, files = files)
  }
  Story("Edited image: tap it to open the editor") {
    val images = remember { listOf(screenshot()) }
    ComposerStory(GalleryComposerHost(), draft = "The totals don't line up", images = images, edits = listOf(galleryEdits))
  }
  Story("Replying to a message") {
    ComposerStory(GalleryComposerHost(), draft = "Why a mutex and not a channel?", quote = GalleryComposerHost.quoted)
  }
  Story("Running, queue and stop") {
    ComposerStory(GalleryComposerHost(RemoteAgentStatusStatus.running), draft = "Also update the docs")
  }
  Story("Model, effort and mode pills") {
    ComposerStory(GalleryComposerHost(permissionMode = "plan"), linked = listOf("/Users/me/Work/website", "/Users/me/Work/docs"))
  }
  Story("Suggested replies") {
    ComposerStory(GalleryComposerHost(followUps = listOf("Yes, add the tests", "Commit it", "Open a pull request")))
  }
  Story("Limit handoff card") {
    val host = remember { GalleryComposerHost(stalled = true, handoffAccounts = GalleryComposerHost.handoff(System.currentTimeMillis())) }
    ComposerStory(host)
  }
  Story("Limit handoff card, alone") {
    val host = remember { GalleryComposerHost(stalled = true) }
    LimitHandoffCard(host, GalleryComposerHost.AGENT, GalleryComposerHost.handoff(System.currentTimeMillis()), host.runners.value) {}
  }
  Story("Stopped agent, crashed") {
    ComposerStory(GalleryComposerHost(RemoteAgentStatusStatus.error, stopReason = AgentStopReason.crashed))
  }
  Story("Stopped agent, can't resume") {
    ComposerStory(GalleryComposerHost(RemoteAgentStatusStatus.error, stopReason = AgentStopReason.killed, resumable = false))
  }
  Story("Stopped agent, disk full") {
    ComposerStory(GalleryComposerHost(RemoteAgentStatusStatus.error, stopReason = AgentStopReason.diskFull), draft = "Carry on with the migration")
  }
  Story("Side question panel") {
    val host = remember {
      GalleryComposerHost(
        sideQuestions = listOf(
          SideQuestion("q1", "Which file holds the gateway's frame limit?", "`packages/host/src/services/file/uploads.ts`: 8 MiB of base64 per envelope.", sent = true),
          SideQuestion("q2", "Is the queue flushed on reconnect?", "Yes. `resyncQueues` reloads every agent's queue once the transport is ready again."),
          SideQuestion("q3", "What does ultracode change?"),
        ),
      )
    }
    SideQuestionPanel(host, GalleryComposerHost.AGENT, Modifier.padding(4.dp))
  }
  Story("Model picker, start") { ModelPickerStory() }
  Story("Model picker, running agent") { ModelPickerStory(running = true) }
  Story("Model picker, searching") { ModelPickerStory(query = "5.5") }
  Story("Start composer") {
    val host = remember { GalleryComposerHost(talked = false) }
    val composer = remember {
      ComposerModel(
        null, GalleryComposerHost.SESSION, host, ComposerScope,
        ComposerStarter("auto", placeholder = "Describe the task; the branch is named from it", needsText = true) { true },
        Preferences(InMemoryKeyValueStore()), DraftAttachments(),
      )
    }
    ChatInputView(composer, footer = { MutedText("New worktree from main", Modifier.padding(top = 6.dp)) })
  }
}

/** The pill's panel on its own, as it floats over a start composer. */
@Composable
private fun ModelPickerStory(running: Boolean = false, query: String? = null) {
  val host = remember { GalleryComposerHost(talked = false) }
  val composer = remember {
    ComposerModel(
      if (running) GalleryComposerHost.AGENT else null, GalleryComposerHost.SESSION, host, ComposerScope,
      if (running) null else ComposerStarter("auto") { true }, Preferences(InMemoryKeyValueStore()), DraftAttachments(),
    )
  }
  Column(Modifier.width(ModelPickerPanelWidth).floatingSurface()) {
    ModelPickerPanel(composer, {}, initialQuery = query.orEmpty())
  }
}

@Composable
private fun ComposerStory(
  host: GalleryComposerHost,
  draft: String = "",
  images: List<ByteArray> = emptyList(),
  linked: List<String> = emptyList(),
  withFile: Boolean = false,
  files: List<PickedFile> = emptyList(),
  quote: RemoteMessage? = null,
  edits: List<ImageEdits> = emptyList(),
) {
  val dictation = rememberRecognizerDictation()
  val composer = remember(host) {
    val preferences = Preferences(InMemoryKeyValueStore())
    preferences.set(draft, PreferenceKey.draft(GalleryComposerHost.AGENT))
    if (linked.isNotEmpty()) {
      preferences.encode(linked, ListSerializer(String.serializer()), PreferenceKey.linkedProjects(GalleryComposerHost.AGENT))
    }
    val drafts = DraftAttachments()
    drafts.save(images.mapNotNull { ImageAttachments.pending(it)?.attachment }, GalleryComposerHost.AGENT, edits)
    ComposerModel(GalleryComposerHost.AGENT, GalleryComposerHost.SESSION, host, ComposerScope, null, preferences, drafts, dictation)
  }
  if (quote != null) LaunchedEffect(composer) { composer.reply(quote) }
  val picked = if (withFile) listOf(PickedFile("design-review.pdf", 482_000) { ByteArray(0) }) else files
  if (picked.isNotEmpty()) LaunchedEffect(composer) { composer.attachFiles(picked) }
  Column { ChatInputView(composer) }
}

/** Three numbered marks with notes and a redacted email. */
private val galleryEdits = ImageEdits(
  marks = listOf(
    ImageMark(ImageMarkKind.Box, 0.06, 0.36, 0.42, 0.22, "This total is off by one row"),
    ImageMark(ImageMarkKind.Arrow, 0.8, 0.82, -0.18, -0.2, "Should align with the card above"),
    ImageMark(ImageMarkKind.Pin, 0.9, 0.08),
  ),
  redactions = listOf(EditRect(0.6, 0.04, 0.22, 0.08)),
)

/** A dashboard screenshot stand-in at a phone's width, as PNG bytes. */
private fun screenshot(): ByteArray {
  val bitmap = Bitmap.createBitmap(1080, 720, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  canvas.drawColor(0xFFF4F5F7.toInt())
  val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  paint.color = 0xFF1F2937.toInt()
  canvas.drawRect(0f, 0f, 1080f, 110f, paint)
  paint.color = 0xFFFFFFFF.toInt()
  paint.textSize = 40f
  canvas.drawText("Revenue", 40f, 70f, paint)
  canvas.drawText("ops@example.com", 660f, 70f, paint)
  for ((i, y) in listOf(150f, 450f).withIndex()) {
    paint.color = 0xFFFFFFFF.toInt()
    canvas.drawRoundRect(40f, y, 1040f, y + 240f, 24f, 24f, paint)
    paint.color = if (i == 0) 0xFF2563EB.toInt() else 0xFF16A34A.toInt()
    canvas.drawRect(80f, y + 140f, 80f + 600f - i * 180f, y + 180f, paint)
    paint.color = 0xFF111827.toInt()
    paint.textSize = 56f
    canvas.drawText(if (i == 0) "$48,210" else "$12,904", 80f, y + 100f, paint)
  }
  val out = java.io.ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
  return out.toByteArray()
}

/** A video's first frame stand-in, square like the attach-time thumbnail, as JPEG bytes. */
private fun videoFrame(): ByteArray {
  val bitmap = Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  canvas.drawColor(0xFFF4F5F7.toInt())
  val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  paint.color = 0xFF1F2937.toInt()
  canvas.drawRect(0f, 0f, 256f, 40f, paint)
  paint.color = 0xFFFFFFFF.toInt()
  canvas.drawRoundRect(20f, 64f, 236f, 200f, 12f, 12f, paint)
  paint.color = 0xFF2563EB.toInt()
  canvas.drawRoundRect(40f, 160f, 216f, 184f, 8f, 8f, paint)
  paint.color = 0xFF111827.toInt()
  paint.textSize = 36f
  canvas.drawText("$48.20", 40f, 120f, paint)
  val out = java.io.ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
  return out.toByteArray()
}

/** A two-tone screenshot stand-in, as PNG bytes. */
private fun swatch(top: Int, bottom: Int): ByteArray {
  val bitmap = Bitmap.createBitmap(160, 120, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  canvas.drawColor(top)
  canvas.drawRect(0f, 70f, 160f, 120f, Paint().apply { color = bottom })
  val out = java.io.ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
  return out.toByteArray()
}
