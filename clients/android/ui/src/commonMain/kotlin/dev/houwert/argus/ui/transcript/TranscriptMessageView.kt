package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.core.routing.EntityReference
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.isOptimistic
import dev.houwert.argus.core.teammates.ThreadAnchor
import dev.houwert.argus.core.transcript.TranscriptTime
import dev.houwert.argus.core.transcript.bodyBlocks
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.util.LinkedProjects
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Chip
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * One message: its text, its images, its tool calls, and whatever decision it is waiting on.
 * [header] is its place in a run (see `TranscriptTime`); set on the desktop, it frames the message
 * with a header line or a hover time in the leading gutter.
 */
@Composable
fun TranscriptMessageView(message: RemoteMessage, modifier: Modifier = Modifier, header: Boolean? = null) {
  val clock = LocalTranscriptClock.current
  val framed = header != null && clock.style == TranscriptTimeStyle.Header
  if (framed) {
    TimedMessage(message, header == true, modifier)
    return
  }
  val slackPost = transcriptEnvironment.slackPosts[message.id]
  if (slackPost != null) {
    SlackPostMessage(slackPost, modifier)
    return
  }
  val handoff = message.handoff
  if (handoff != null) {
    HandoffDivider(handoff, modifier)
    return
  }
  val change = message.change
  if (change != null) {
    ChangeDivider(change, message.textBlocks.firstOrNull().orEmpty(), modifier)
    return
  }
  val dutyRun = message.dutyRun
  if (dutyRun != null) {
    DutyRunDivider(dutyRun, transcriptEnvironment.openDutyRun, modifier)
    return
  }
  val wake = message.wake
  if (wake != null) {
    WakeDivider(wake, message.textBlocks.firstOrNull() ?: "Picked back up on its own", modifier)
    return
  }
  val note = message.note
  if (note != null) {
    NoteDivider(note, message.textBlocks.firstOrNull().orEmpty(), modifier)
    return
  }
  ChatMessage(message, modifier, showTime = true)
}

/** Desktop: markers keep the gutter's inset; messages get their header line or hover time. */
@Composable
private fun TimedMessage(message: RemoteMessage, header: Boolean, modifier: Modifier) {
  val env = transcriptEnvironment
  val isMarker = env.slackPosts[message.id] != null || message.handoff != null || message.change != null ||
    message.dutyRun != null || message.wake != null || message.note != null
  if (isMarker) {
    TranscriptMessageView(message, modifier.padding(start = TimeGutter))
    return
  }
  val isUser = message.role == RemoteMessageRole.user
  val sending = HostStore.isOptimistic(message.id)
  val clock = LocalTranscriptClock.current
  val sender = if (clock.namesSenders) TranscriptTime.senderName(message, clock.agentName) else null
  TimedMessageFrame(sender, message.timestamp, header, sending, isUser, modifier.fillMaxWidth()) {
    // "Sending" goes in the header line when there is one, under the bubble otherwise.
    ChatMessage(message, Modifier, showTime = false, showSending = sending && !(header && message.timestamp != null))
  }
}

@Composable
private fun ChatMessage(message: RemoteMessage, modifier: Modifier, showTime: Boolean, showSending: Boolean = showTime) {
  val isUser = message.role == RemoteMessageRole.user
  if (isUser) {
    val anchor = transcriptEnvironment.threadAnchors[message.id]
    // A sent message is inset from the leading edge; a reply fills the column, as on the Mac.
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
      Spacer(Modifier.width(40.dp))
      MessageColumn(message, true, Modifier.weight(1f, fill = false), anchor, showTime, showSending)
    }
  } else {
    MessageColumn(message, false, modifier.fillMaxWidth(), showTime = showTime, showSending = showSending)
  }
}

@Composable
private fun MessageColumn(
  message: RemoteMessage,
  isUser: Boolean,
  modifier: Modifier = Modifier,
  anchor: ThreadAnchor? = null,
  showTime: Boolean = true,
  showSending: Boolean = showTime,
) {
  val theme = ArgusTheme.colors
  val env = transcriptEnvironment
  // A thread's anchor isn't this chat's message: nothing to copy, edit or fork from here.
  val menu = env.messageMenu.takeIf { anchor == null }
  val pending = LocalPending.current
  val align = if (isUser) Alignment.End else Alignment.Start
  val linked = remember(message) { if (isUser) LinkedProjects.parsePreamble(message.textBlocks.joinToString("\n")) else null }
  val textBlocks = remember(message) { message.bodyBlocks }
  // A call waiting on a decision sits at the transcript's foot (`TranscriptPrompts`), as on the Mac.
  val settledCalls = message.toolCalls.filter { !pending.isPending(it) }
  val hasBubble = textBlocks.isNotEmpty() || settledCalls.isNotEmpty() || message.command != null
  Column(modifier, horizontalAlignment = align, verticalArrangement = Arrangement.spacedBy(6.dp)) {
    // Attachments sit beside the bubble, not inside it, so they read as sent with it.
    val refs = message.images.orEmpty()
    if (refs.isNotEmpty()) {
      val images = remember(refs) { refs.map(ChatImageRef::of) }
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (image in images.take(3)) TranscriptImage(image, siblings = images, maxHeight = 140.dp)
      }
      if (refs.size > 3) Text("+${refs.size - 3} more", color = theme.textSecondary, style = argusFont(12))
    }
    // Above the bubble, so the reply reads as answering it.
    message.quote?.let { quote ->
      QuoteBlock(quote.text, quoteAuthor(quote.role), Modifier.padding(horizontal = if (isUser) 4.dp else 0.dp))
    }
    if (hasBubble) {
      Column(
        // Only the user's bubble has a shape; clipping the bare reply would cut its first letter's corner.
        if (isUser) Modifier.clip(RoundedCornerShape(ArgusMetrics.radius)).background(theme.accentSoft).padding(11.dp) else Modifier,
        horizontalAlignment = align,
        verticalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        message.command?.let { MessageMenuArea(menu, message) { CommandChip(it, size = 13) } }
        if (textBlocks.isNotEmpty()) {
          // On the text alone: a long press or right-click on a tool card or its prompt isn't about the message.
          MessageMenuArea(menu, message) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
              val agentImages = remember(message) { if (isUser) null else agentMessageImages(textBlocks) }
              CompositionLocalProvider(LocalCodeCopySurface provides CodeCopySurface.Chat, LocalAgentMessageImages provides agentImages) {
                for (block in textBlocks) MarkdownView(block, baseSize = 15, mentions = isUser, teammates = message.teammates)
              }
            }
          }
        }
        for (call in settledCalls) ToolCallCard(call)
      }
    }
    if (!isUser && textBlocks.isNotEmpty() && !HostStore.isOptimistic(message.id)) MessageReferenceCards(textBlocks)
    // Directly under its bubble, so it never reads as the next message's.
    anchor?.let { ThreadAnchorReplies(it, env.openThread) }
    val source = message.source
    if (message.isError == true || source != null || message.author != null || anchor != null) {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        anchor?.let { ThreadSurfaceMark(it) }
        if (source != null) Badge(messageSourceBadge(source))
        message.author?.let { MessageAuthorBadge(it, message.authorUrl) }
        if (message.isError == true) Badge("error", tone = Tone.Danger)
      }
    }
    val paths = linked?.paths.orEmpty()
    if (paths.isNotEmpty()) {
      Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (path in paths) Chip(path.substringAfterLast('/').ifEmpty { path }, icon = Icon.folder)
      }
    }
    if (HostStore.isOptimistic(message.id)) {
      if (showSending) SendingLabel()
    } else if (showTime) {
      message.timestamp?.let {
        Text(
          LocalTranscriptClock.current.time(it),
          color = theme.textMuted.copy(alpha = theme.textMuted.alpha * 0.7f), style = argusFont(11),
        )
      }
    }
  }
}

/** What a finished reply links, as cards under it; never this transcript's own agent or its session. */
@Composable
private fun MessageReferenceCards(textBlocks: List<String>) {
  if (LocalReferenceCards.current == null) return
  val env = transcriptEnvironment
  val references = remember(textBlocks, env.agentKey) {
    val ownSession = env.host.statusByAgent.value[env.agentKey]?.sessionId
    EntityLink.extractLabelled(textBlocks.joinToString("\n\n")) { ref ->
      (ref is EntityReference.Agent && ref.agentId == env.agentKey) || (ref is EntityReference.Session && ref.sessionId == ownSession)
    }
  }
  ReferenceCards(references, Modifier.padding(top = 6.dp))
}

/** Stands in for the timestamp until the computer has the message. */
@Composable
internal fun SendingLabel() {
  val theme = ArgusTheme.colors
  Row(Modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
    CircularProgressIndicator(Modifier.size(9.dp), color = theme.textMuted, strokeWidth = 1.5.dp)
    Text("Sending", color = theme.textMuted, style = argusFont(11))
  }
}
