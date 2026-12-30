package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.sessions.ComposerStart
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.kit.protocol.generated.RemotePermissionMode
import dev.houwert.argus.kit.storage.PreferenceKey
import dev.houwert.argus.kit.util.LinkedProjects
import dev.houwert.argus.core.images.ImageEditNotes
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.ui.imageeditor.ImageEditFlatten
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer

// Sending, queueing and starting, the draft's load and save, and attachments.

/** A busy agent takes the message into its running turn; `afterTurn` holds it in the queue until the turn ends. */
fun ComposerModel.submit(redirect: ComposerStarter? = null, afterTurn: Boolean = false) {
  if (!isEnabled || dictation.value.isActive || isUploadingFiles) return
  if (!hasContent && sendTarget(redirect)?.needsContent != false) return
  val typed = trimmedText
  val images = images.value
  val elements = elements.value
  val files = files.value

  // Handled here rather than sent to the CLI.
  val local = SlashCommandMenu.local(typed)
  if (images.isEmpty() && elements.isEmpty() && files.isEmpty() && linkedProjects.value.isEmpty() && local != null &&
    local != SlashCommandMenu.Local.ShowUsageLimits
  ) {
    clearComposer(sent = false)
    when (local) {
      SlashCommandMenu.Local.TogglePlan ->
        setPermissionMode(if (permissionMode == RemotePermissionMode.plan) RemotePermissionMode.auto else RemotePermissionMode.plan)
      is SlashCommandMenu.Local.SetModel ->
        if (starter != null) draftModel.value = local.model else scope.launch { host.setModel(agentId, local.model) }
      SlashCommandMenu.Local.OpenModelPicker -> _showingModelPicker.value = true
      SlashCommandMenu.Local.ShowUsageLimits -> Unit
    }
    return
  }

  var display = if (typed.isEmpty() && images.isNotEmpty() && files.isEmpty()) "(see attached images)" else typed
  PendingFile.mentions(files)?.let { mentions -> display = if (display.isEmpty()) mentions else "$display\n\n$mentions" }
  val crops = elements.mapNotNull { it.crop }
  // Numbered after the picked elements' crops, which go out first.
  val notes = images.mapIndexedNotNull { offset, image -> ImageEditNotes.notes(image.edits.marks, crops.size + offset + 1) }
  if (notes.isNotEmpty()) display = (listOf(display.ifEmpty { "(see the annotated image)" }) + notes).joinToString("\n\n")
  var message = display
  if (elements.isNotEmpty()) {
    message = PickedElement.body(display, elements)
    display = PickedElement.display(display, elements)
  }
  val links = linkedProjects.value
  val body = if (message.isEmpty()) "" else LinkedProjects.buildPreamble(links, message)
  // Shown instead of the context blocks; the preamble stays, the transcript draws it as chips.
  val shown = if (elements.isEmpty()) null else LinkedProjects.buildPreamble(links, display)
  val attachments: suspend () -> List<RemoteImageAttachment> = { crops + flattened(images) }
  sendTarget(redirect)?.let { target ->
    if (!canSend(redirect)) return
    return start(target, body, display, attachments)
  }
  val quote = _quote.value
  if (stopNotice != null) return resumeThenSend(body, attachments, shown, quote)
  val queue = afterTurn && isRunning
  clearComposer()
  clearLinks()
  clearQuote()
  val agentId = agentId
  scope.launch {
    // The bubble keeps the preamble: the transcript draws it as linked-project chips.
    // A plain send can still come back queued (a pending prompt, a paused agent); the store reloads the queue then.
    if (queue) host.queueMessage(agentId, body, attachments(), shown ?: body, quote)
    else host.sendMessage(agentId, body, attachments(), shown, quote)
  }
}

/** Starts the agent; the draft stays put until it has. */
private fun ComposerModel.start(target: ComposerStarter, body: String, display: String, attachments: suspend () -> List<RemoteImageAttachment>) {
  _starting.value = true
  // Redirected from a live agent, the new one takes this one's settings.
  val live = starter == null
  val withImages = offersImagesAndEffort.value
  val request = ComposerStart(
    message = body,
    displayText = display,
    images = emptyList(),
    permissionMode = draftMode.value ?: if (live) permissionMode else null,
    model = draftModel.value ?: if (live) status?.model else null,
    effort = if (withImages) draftEffort.value ?: if (live) host.effortByAgent.value[agentId] else null else null,
    runnerId = runner.value?.id,
    accountId = if (starter != null && offersAccounts) draftAccount.value else null,
  )
  scope.launch {
    val started = try {
      target.start(if (withImages) request.copy(images = attachments()) else request)
    } finally {
      _starting.value = false
    }
    if (!started) return@launch
    // The message went to a new agent: this one's shared draft is cleared by hand.
    clearComposer(sent = false)
    clearLinks()
    draftMode.value = null
    draftModel.value = null
    draftEffort.value = null
    draftAccount.value = null
  }
}

/** `sent`: the host took the message for this agent and clears its shared draft itself. */
internal fun ComposerModel.clearComposer(sent: Boolean = true) {
  replaceText("", 0, typed = false)
  _images.value = emptyList()
  _elements.value = emptyList()
  _files.value = emptyList()
  preferences.remove(PreferenceKey.draft(agentId))
  draftImages.remove(agentId)
  draftCleared(sent)
}

/** A link rides one message, not every one after it. */
internal fun ComposerModel.clearLinks() {
  _linkedProjects.value = emptyList()
  preferences.remove(PreferenceKey.linkedProjects(agentId))
}

internal val linkedSerializer = ListSerializer(String.serializer())

/** Restores the draft, then fetches what the menus and pickers offer. */
suspend fun ComposerModel.load() {
  restoreDraft()
  _linkedProjects.value = preferences.decode(PreferenceKey.linkedProjects(agentId), linkedSerializer).orEmpty()
  // Files first: capabilities wait on the CLI's first turn. Teammates need no session: the Assistant mentions them too.
  sessionId?.let { sessionId ->
    val files = host.listFiles(sessionId)
    mentionFiles.value = files
    mentionDirectories.value = MentionPicker.directories(files)
  }
  mentionTeammates.value = host.mentionableTeammates()
  sessionId?.let { sessionId ->
    // The account picker reads the session's pin and the account list.
    if (host.claudeAccounts.value == null) host.refreshClaudeAccounts()
    val repoRoot = host.repoRoot(sessionId)
    if (host.claudeAccountId(sessionId) == null && repoRoot != null && host.sessionsByRepo.value[repoRoot] == null) {
      host.loadSessions(repoRoot)
    }
  }
  if (starter != null) {
    sessionId?.let { host.loadStartOptions(it, null) }
    return
  }
  host.loadQueue(agentId)
  host.loadCapabilities(agentId)
}

// Images

/** Picked, pasted or shot images; `via` reports how, when the host can't tell. */
fun ComposerModel.attach(pending: List<PendingImage>, via: ChatInputAffordance? = null) {
  if (pending.isEmpty()) return
  via?.let { onAffordance?.invoke(it) }
  _images.value = _images.value + pending
  saveImages()
  pushAddedImages(pending)
}

fun ComposerModel.removeImage(id: String) {
  _images.value = _images.value.filterNot { it.id == id }
  saveImages()
  pushRemovedImage(id)
}

/** The image editor's Done: the edits replace the image's, nothing baked in until it is sent. */
fun ComposerModel.setEdits(id: String, edits: ImageEdits) {
  _images.value = _images.value.map { if (it.id == id) it.copy(edits = edits) else it }
  saveImages()
  pushImageEdits(id)
}

/** Images ride the draft as its text does, so a switch away or a relaunch keeps them, edits and all. */
internal fun ComposerModel.saveImages() {
  draftImages.save(_images.value.map { it.attachment }, agentId, _images.value.map { it.edits })
  updateShareCache { it }
}

/**
 * The images as they go out, edits baked in off the main thread. A redacted image that can't be
 * redrawn stays behind rather than going out unredacted.
 */
internal suspend fun flattened(images: List<PendingImage>): List<RemoteImageAttachment> {
  if (images.all { it.edits.isEmpty }) return images.map { it.attachment }
  return withContext(Dispatchers.Default) {
    images.mapNotNull { image ->
      when (val result = ImageEditFlatten.flatten(image.attachment, image.edits)) {
        is ImageEditFlatten.Result.Sent -> result.attachment
        ImageEditFlatten.Result.Withheld -> null
      }
    }
  }
}

// Files

/**
 * A non-image file picked to attach: its name and bytes, read where only this device can reach;
 * a video also its frame and where to play it from.
 */
class PickedFile(
  val name: String,
  val size: Long,
  val video: VideoPreview? = null,
  val source: String? = null,
  val read: () -> ByteArray?,
)

/** A chip each while it reaches the session's machine, dropped if it can't. */
fun ComposerModel.attachFiles(picked: List<PickedFile>) {
  if (picked.isEmpty()) return
  onAffordance?.invoke(ChatInputAffordance.FileAttach)
  if (picked.any { PendingFile.isVideoName(it.name) }) onAffordance?.invoke(ChatInputAffordance.VideoAttach)
  for (item in picked) {
    val pending = PendingFile(item.name, item.size, video = item.video, source = item.source)
    _files.value = _files.value + pending
    scope.launch {
      val path = host.hostPath(item.name, item.size, item.read, sessionId)
      val current = _files.value
      if (current.none { it.id == pending.id }) return@launch
      _files.value = if (path != null) current.map { if (it.id == pending.id) it.copy(path = path) else it }
      else current.filterNot { it.id == pending.id }
    }
  }
}

fun ComposerModel.removeFile(id: String) {
  _files.value = _files.value.filterNot { it.id == id }
}

// Elements

fun ComposerModel.attach(element: PickedElement) {
  _elements.value = _elements.value + element
  pushElements()
}

fun ComposerModel.removeElement(id: String) {
  _elements.value = _elements.value.filterNot { it.id == id }
  pushElements()
}
