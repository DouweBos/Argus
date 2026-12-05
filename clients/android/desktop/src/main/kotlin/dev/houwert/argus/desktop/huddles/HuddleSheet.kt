package dev.houwert.argus.desktop.huddles

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.core.stores.HuddleStore
import dev.houwert.argus.kit.protocol.generated.HuddleGuestModel
import dev.houwert.argus.kit.protocol.generated.HuddleRoomModel
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** The session toolbar's huddle button: lit while a room is live on the agent in front. */
@Composable
fun HuddleButton(store: HuddleStore, agentId: String?, hostLabel: String?, onEvent: (HuddleAction) -> Unit) {
  if (agentId == null) return
  val rooms by store.rooms.collectAsState()
  var open by remember { mutableStateOf(false) }
  val live = rooms.any { it.agentId == agentId }
  FlatIconButton(Icon.share, if (live) "Huddle" else "Start Huddle", selected = live, tint = if (live) ArgusTheme.colors.accent else null) {
    open = true
  }
  if (open) HuddleSheet(store, agentId, hostLabel, onEvent) { open = false }
}

/** What a huddle did, for telemetry. */
enum class HuddleAction { Start, Stop, Approve, Deny, Remove, Say }

/** Share the agent's chat with teammates: the link, who's asking to join, the room's chat, stop. */
@Composable
fun HuddleSheet(store: HuddleStore, agentId: String, hostLabel: String?, onEvent: (HuddleAction) -> Unit, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  val rooms by store.rooms.collectAsState()
  val error by store.error.collectAsState()
  val room = rooms.firstOrNull { it.agentId == agentId }
  val scope = rememberCoroutineScope()
  var starting by remember { mutableStateOf(false) }
  var startError by remember { mutableStateOf<String?>(null) }
  val shape = RoundedCornerShape(12.dp)
  Dialog(onDismissRequest = onDismiss) {
    Column(
      Modifier.width(460.dp).clip(shape).background(theme.bg).border(1.dp, theme.border, shape).padding(20.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Huddle", Modifier.weight(1f), color = theme.text, style = argusFont(18, FontWeight.SemiBold))
        FlatIconButton(Icon.close, "Close", size = 28.dp, onClick = onDismiss)
      }
      (error ?: startError)?.let { Text(it, color = theme.error, style = argusFont(13)) }
      if (room == null) {
        Text(
          "Share this agent's chat with teammates through a link. They can read along, chat, and ask the agent things once you let them in.",
          color = theme.textSecondary, style = argusFont(13),
        )
        Btn(if (starting) "Starting" else "Start Huddle", enabled = !starting, hugs = true) {
          starting = true
          scope.launch {
            startError = store.start(agentId, hostLabel)
            if (startError == null) onEvent(HuddleAction.Start)
            starting = false
          }
        }
      } else {
        RoomBody(store, room, onEvent)
      }
    }
  }
}

@Composable
private fun RoomBody(store: HuddleStore, room: HuddleRoomModel, onEvent: (HuddleAction) -> Unit) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val clipboard = LocalClipboardManager.current
  room.url?.let { url ->
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      Text(url, Modifier.weight(1f), color = theme.text, style = argusFont(12, mono = true), maxLines = 1)
      Btn("Copy Link", tone = ButtonTone.Ghost, small = true, hugs = true) { clipboard.setText(AnnotatedString(url)) }
    }
  }
  if (room.guests.isNotEmpty()) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      for (guest in room.guests) GuestRow(guest) { action ->
        scope.launch {
          when (action) {
            HuddleAction.Approve -> store.approve(room, guest.devStaticPub)
            HuddleAction.Deny -> store.deny(room, guest.devStaticPub)
            else -> store.remove(room, guest.devStaticPub)
          }
          onEvent(action)
        }
      }
    }
  } else {
    Text("Nobody has joined yet.", color = theme.textMuted, style = argusFont(13))
  }
  LazyColumn(Modifier.fillMaxWidth().heightIn(max = 220.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
    items(room.chat, key = { it.id }) { message ->
      Text("${message.author}: ${message.text}", color = theme.text, style = argusFont(13))
    }
  }
  var draft by remember { mutableStateOf("") }
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Box(Modifier.weight(1f)) {
      ThemedTextField(draft, { draft = it }, "Message the room", onSubmit = {
        val text = draft
        draft = ""
        scope.launch { store.say(room, text); onEvent(HuddleAction.Say) }
      })
    }
  }
  Btn("Stop Huddle", tone = ButtonTone.Danger, small = true, hugs = true) {
    scope.launch { store.stop(room); onEvent(HuddleAction.Stop) }
  }
}

@Composable
private fun GuestRow(guest: HuddleGuestModel, act: (HuddleAction) -> Unit) {
  val theme = ArgusTheme.colors
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Text(guest.label, Modifier.weight(1f), color = theme.text, style = argusFont(14))
    if (guest.state.rawValue == "pending") {
      Btn("Let In", small = true, hugs = true) { act(HuddleAction.Approve) }
      Btn("Deny", tone = ButtonTone.Ghost, small = true, hugs = true) { act(HuddleAction.Deny) }
    } else {
      Text(if (guest.connected) "In the room" else "Away", color = theme.textMuted, style = argusFont(12))
      Btn("Remove", tone = ButtonTone.Ghost, small = true, hugs = true) { act(HuddleAction.Remove) }
    }
  }
}
