package dev.houwert.argus.ui.composer

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.TooltipArea
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draganddrop.DragAndDropEvent
import androidx.compose.ui.draganddrop.DragAndDropTarget
import androidx.compose.ui.draganddrop.DragData
import androidx.compose.foundation.draganddrop.dragAndDropTarget
import androidx.compose.ui.draganddrop.dragData
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isSecondaryPressed
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.stores.dismissLimitResume
import dev.houwert.argus.core.stores.loadRunners
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.ContextMeter
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.ReadingColumn
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.imageeditor.ImageEditor
import dev.houwert.argus.ui.sessions.CrossProjectOffer
import dev.houwert.argus.ui.starprompt.StarPromptBanner
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/**
 * The desktop composer: menus and suggestions above one card holding the attachments, the field,
 * and the agent's settings as pills beside attach and send. Files come from the open dialog, a
 * drop onto the card, or the clipboard. Dictation is the phone's for now.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
actual fun PhoneChatInputView(
  composer: ComposerModel,
  modifier: Modifier,
  redirect: ComposerStarter?,
  footer: (@Composable () -> Unit)?,
  typing: ComposerTyping?,
  onOpenContinuedAgent: ((RemoteAgentStatus) -> Unit)?,
  simple: Boolean,
  placeholder: String?,
  onReplacedAgent: ((RemoteAgentStatus) -> Unit)?,
) {
  composer.simple = simple
  composer.onOpenAgent = onOpenContinuedAgent
  composer.onReplaced = onReplacedAgent
  composer.observe()
  val host = composer.host
  val scope = rememberCoroutineScope()
  var keyboardMenu by remember(composer) { mutableStateOf(false) }
  var picker by remember(composer) { mutableStateOf<PhoneComposerPicker?>(null) }
  var modelOpen by remember(composer) { mutableStateOf(false) }
  val text by composer.text.collectAsState()
  val status = composer.status
  val (handoffAccounts, dropOffer) = rememberLimitHandoffOffer(host, composer.agentId, status)

  LaunchedEffect(composer) { composer.load() }
  // An agent's draft follows the user between devices while this composer shows.
  LaunchedEffect(composer) { composer.syncDraft() }
  LaunchedEffect(host) { host.loadRunners() }
  DisposableEffect(composer) { onDispose { composer.stopDictation() } }
  LaunchedEffect(composer, text.isEmpty()) { if (composer.starter == null) typing?.invoke(composer.agentId, text.isNotEmpty()) }
  val wantsModelPicker by composer.showingModelPicker.collectAsState()
  LaunchedEffect(wantsModelPicker) {
    if (!wantsModelPicker) return@LaunchedEffect
    composer.pickerShown()
    modelOpen = true
  }

  Column(modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Column(Modifier.widthIn(max = ReadingColumn.MAX_WIDTH.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      ComposerModel.pendingLimitResume(status)?.let { at ->
        Banner(Labels.limitResumeBanner(at), actionLabel = "Cancel", onAction = { scope.launch { host.dismissLimitResume(composer.agentId) } })
      }
      val runners = host.continueRunners(composer.agentId)
      if (LimitHandoff.shows(handoffAccounts, status, runners)) {
        LimitHandoffCard(
          host, composer.agentId, handoffAccounts.orEmpty(), if (LimitHandoff.isStalled(status)) runners else emptyList(),
          onContinued = onOpenContinuedAgent, onHandedOff = dropOffer,
        )
      }
      composer.stopNotice?.let { StoppedAgentCard(composer, it) }
      val linked by composer.linkedProjects.collectAsState()
      if (!simple && composer.starter == null && linked.isNotEmpty()) {
        val branch = host.sessionsByRepo.value.values.flatten().firstOrNull { it.id == composer.sessionId }?.branch
        CrossProjectOffer(host, composer.sessionId, branch, linked)
      }
      if (!simple && composer.starter == null && text.isEmpty() && status?.status == RemoteAgentStatusStatus.idle) StarPromptBanner(host)
      val slash = composer.slashItems
      val mentions = if (slash.isEmpty()) composer.mentionItems else emptyList()
      val highlighted = if (keyboardMenu) composer.menuIndex.value else -1
      when {
        slash.isNotEmpty() -> PhoneSlashList(slash, highlighted = highlighted) { composer.acceptSlash(it) }
        mentions.isNotEmpty() -> PhoneMentionList(composer.mentionHeader, mentions, highlighted = highlighted) { composer.acceptMention(it) }
        !composer.hasContent && composer.followUps.isNotEmpty() -> FollowUpSuggestionRow(composer.followUps) { composer.acceptFollowUp(it) }
      }
      RunnerSwitchHint(composer)
      Column {
        ComposerCard(composer, redirect, simple, placeholder, { keyboardMenu = true }, { DesktopModelPill(composer, modelOpen) { modelOpen = it } }) { picker = it }
        if (footer != null) Box(Modifier.padding(horizontal = 12.dp)) { footer() }
      }
    }
  }
  picker?.let { which -> PhoneComposerPickerSheet(composer, which) { picker = null } }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun ComposerCard(
  composer: ComposerModel,
  redirect: ComposerStarter?,
  simple: Boolean,
  customPlaceholder: String?,
  onMenuKey: () -> Unit,
  modelPill: @Composable () -> Unit,
  onPick: (PhoneComposerPicker) -> Unit,
) {
  composer.observe()
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ComposerMetrics.boxRadius)
  val scope = rememberCoroutineScope()
  val images = composer.images.value
  val files = composer.files.value
  var dropping by remember { mutableStateOf(false) }
  var editing by remember { mutableStateOf<String?>(null) }
  val takesFiles = composer.offersImagesAndEffort.value && composer.isEnabled
  fun take(split: DesktopAttachments.Split, via: ChatInputAffordance) {
    if (split.images.isNotEmpty()) composer.attach(split.images, via)
    if (split.files.isNotEmpty()) composer.attachFiles(split.files)
  }
  val drop = remember(composer) {
    object : DragAndDropTarget {
      override fun onEntered(event: DragAndDropEvent) { dropping = true }
      override fun onExited(event: DragAndDropEvent) { dropping = false }
      override fun onEnded(event: DragAndDropEvent) { dropping = false }
      override fun onDrop(event: DragAndDropEvent): Boolean {
        dropping = false
        val uris = (event.dragData() as? DragData.FilesList)?.readFiles() ?: return false
        scope.launch { take(DesktopAttachments.split(DesktopAttachments.filesFromUris(uris)), ChatInputAffordance.ImageAttach) }
        return true
      }
    }
  }
  Column(
    Modifier.fillMaxWidth().clip(shape).background(theme.surface)
      .border(1.dp, if (dropping) theme.accent else theme.border, shape)
      .then(if (takesFiles) Modifier.dragAndDropTarget(shouldStartDragAndDrop = { it.dragData() is DragData.FilesList }, target = drop) else Modifier),
  ) {
    ComposerQuoteChip(composer, Modifier.padding(start = 12.dp, end = 6.dp, top = 8.dp))
    if (images.isNotEmpty() || files.isNotEmpty()) {
      AttachmentStrip(
        images, files, { composer.removeImage(it) }, { composer.removeFile(it) }, { editing = it },
        { file -> file.source?.let { scope.launch { DesktopVideoPreview.play(it) } } },
        Modifier.padding(start = 10.dp, end = 10.dp, top = 10.dp),
      )
    }
    images.firstOrNull { it.id == editing }?.let { image ->
      ImageEditor(image.attachment, image.edits, { composer.setEdits(image.id, it); editing = null }) { editing = null }
    }
    val field = @Composable { fieldModifier: Modifier ->
      key(composer) {
        DesktopComposerField(
          composer, placeholder(composer, redirect, customPlaceholder), fieldModifier, enabled = composer.isEnabled,
          onKey = { if (it == ComposerKey.Up || it == ComposerKey.Down) onMenuKey(); composer.handle(it, redirect) },
          onPasteAttachments = if (!takesFiles) null else {
            { scope.launch { DesktopAttachments.fromClipboard()?.let { take(it, ChatInputAffordance.ImagePaste) } } }
          },
        )
      }
    }
    if (simple) {
      Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.Bottom) {
        field(Modifier.weight(1f))
        ComposerActions(composer, redirect, simple = true) { take(it, ChatInputAffordance.ImageAttach) }
      }
    } else {
      field(Modifier.padding(horizontal = 8.dp).padding(top = 6.dp))
      PillsBesideActions(
        Modifier.fillMaxWidth().padding(start = 6.dp, end = 8.dp, bottom = 8.dp),
        pills = { PhoneComposerPills(composer, modelPill = modelPill, onPick = onPick) },
        actions = { ComposerActions(composer, redirect) { take(it, ChatInputAffordance.ImageAttach) } },
      )
    }
  }
}

/** Attach, then send; or, while the agent works, steer it and stop. */
@Composable
private fun ComposerActions(composer: ComposerModel, redirect: ComposerStarter?, simple: Boolean = false, attach: (DesktopAttachments.Split) -> Unit) {
  composer.observe()
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    val tokens = composer.contextTokens
    if (!simple && tokens > 0) ContextMeter(tokens, composer.contextLimit)
    if (composer.offersImagesAndEffort.value) {
      FlatIconButton(Icon.paperclip, "Attach Files", size = ComposerMetrics.roundButton, enabled = composer.isEnabled) {
        scope.launch {
          val chosen = DesktopAttachments.choose()
          if (chosen.isNotEmpty()) attach(DesktopAttachments.split(chosen))
        }
      }
    }
    when {
      composer.isRunning -> {
        if (composer.hasContent) BusySendButton(composer)
        ComposerRoundButton(ComposerRoundKind.Stop, "Interrupt") { composer.interrupt() }
      }
      composer.starting.value -> Box(Modifier.size(ComposerMetrics.roundButton).semantics { contentDescription = "Starting" }, contentAlignment = Alignment.Center) {
        CircularProgressIndicator(Modifier.size(20.dp), color = theme.textMuted, strokeWidth = 2.dp)
      }
      else -> ComposerRoundButton(
        ComposerRoundKind.Send, if (composer.starter == null) "Send" else "Start agent",
        enabled = composer.isEnabled && composer.canSend(redirect),
      ) { composer.submit(redirect) }
    }
  }
}

/** The images and files waiting to go out, each with a remove badge. */
@Composable
private fun AttachmentStrip(
  images: List<PendingImage>,
  files: List<PendingFile>,
  onRemoveImage: (String) -> Unit,
  onRemoveFile: (String) -> Unit,
  onEditImage: (String) -> Unit,
  onPlayVideo: (PendingFile) -> Unit,
  modifier: Modifier = Modifier,
) {
  Row(modifier.horizontalScroll(rememberScrollState()).padding(top = 6.dp, end = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    for (image in images) {
      Box {
        Thumbnail(image, { onEditImage(image.id) }) { onRemoveImage(image.id) }
        RemoveBadge("Remove image", Modifier.align(Alignment.TopEnd)) { onRemoveImage(image.id) }
      }
    }
    for (file in files) {
      Box {
        PendingAttachmentChip(file, onPlay = onPlayVideo)
        RemoveBadge("Remove ${file.name}", Modifier.align(Alignment.TopEnd)) { onRemoveFile(file.id) }
      }
    }
  }
}

/** Click to edit; its tooltip and right-click menu say Edit Image. */
@OptIn(ExperimentalFoundationApi::class, ExperimentalComposeUiApi::class)
@Composable
private fun Thumbnail(image: PendingImage, onEdit: () -> Unit, onRemove: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  var menu by remember { mutableStateOf(false) }
  TooltipArea(
    tooltip = {
      Text(
        "Edit Image",
        Modifier.background(theme.surface, RoundedCornerShape(6.dp)).border(1.dp, theme.border, RoundedCornerShape(6.dp))
          .padding(horizontal = 8.dp, vertical = 4.dp),
        color = theme.text, style = argusFont(12),
      )
    },
    delayMillis = 500,
  ) {
    Box(
      Modifier.onPointerEvent(PointerEventType.Press) { event ->
        if (event.buttons.isSecondaryPressed) {
          menu = true
          event.changes.forEach { it.consume() }
        }
      },
    ) {
      PendingImageThumbnail(
        image, 56.dp,
        Modifier.argusClickable(interaction, shape = RoundedCornerShape(ArgusMetrics.radiusSmall), label = "Edit Image", onClick = onEdit),
      )
      DropdownMenu(menu, { menu = false }, containerColor = theme.surface) {
        DropdownMenuItem({ Text("Edit Image") }, { menu = false; onEdit() })
        DropdownMenuItem({ Text("Remove") }, { menu = false; onRemove() })
      }
    }
  }
}

@Composable
private fun RemoveBadge(label: String, modifier: Modifier, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Box(
    modifier.offset(x = 8.dp, y = (-8).dp).size(22.dp).argusClickable(interaction, shape = CircleShape, label = label, onClick = onClick),
    contentAlignment = Alignment.Center,
  ) {
    Box(Modifier.size(18.dp).background(theme.accent, CircleShape), contentAlignment = Alignment.Center) {
      Icon(Icon.close, label, Modifier.size(11.dp), tint = theme.onAccent)
    }
  }
}

private fun placeholder(composer: ComposerModel, redirect: ComposerStarter?, custom: String?): String =
  composer.stoppedPlaceholder
    ?: if (!composer.isEnabled) "Agent is not running"
    else (redirect ?: composer.starter)?.placeholder ?: custom ?: composer.mentionPlaceholder

/** The pills and the actions on one line when they fit; otherwise the pills take the width with the actions under them. */
@Composable
private fun PillsBesideActions(modifier: Modifier, pills: @Composable () -> Unit, actions: @Composable () -> Unit) {
  SubcomposeLayout(modifier) { constraints ->
    val width = constraints.maxWidth
    val gap = 4.dp.roundToPx()
    val oneRow = ComposerMetrics.pillHeight.roundToPx() + 1
    val action = subcompose("actions", actions).first().measure(constraints.copy(minWidth = 0))
    val beside = subcompose("beside", pills).first().measure(constraints.copy(minWidth = 0, maxWidth = width - gap - action.width))
    if (beside.height <= oneRow) {
      val height = maxOf(beside.height, action.height)
      layout(width, height) {
        beside.placeRelative(0, height - beside.height)
        action.placeRelative(width - action.width, height - action.height)
      }
    } else {
      val above = subcompose("above", pills).first().measure(constraints.copy(minWidth = 0, maxWidth = width))
      layout(width, above.height + action.height) {
        above.placeRelative(0, 0)
        action.placeRelative(width - action.width, above.height)
      }
    }
  }
}

/** Dictation stays on the phone for now: no recognizer here. */
@Composable
actual fun rememberPlatformDictation(): ((handsFree: Boolean) -> DictationEngine)? = null

@Composable
actual fun rememberPlatformVoice(): VoiceEnvironment? = null
