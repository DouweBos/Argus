package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isSecondaryPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.launch

/**
 * A reply the teammate posted to Slack, as Slack has it, marked as sent there. With [SlackPostActions],
 * a right-click or long press offers Edit (in place) and Delete.
 */
@Composable
internal fun SlackPostMessage(post: SlackPostRef, modifier: Modifier = Modifier, startEditing: Boolean = false) {
  val theme = ArgusTheme.colors
  val env = transcriptEnvironment
  val actions = env.slackPostActions
  var editing by rememberSaveable(post.messageId) { mutableStateOf(startEditing) }
  var menuOpen by remember { mutableStateOf(false) }
  var confirmingDelete by remember { mutableStateOf(false) }
  var deleting by remember { mutableStateOf(false) }
  var error by remember(post.messageId) { mutableStateOf<String?>(null) }

  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    if (editing && actions != null) {
      SlackPostEditor(post, actions, onDone = { editing = false })
    } else {
      Box(Modifier.fillMaxWidth().postMenu(actions != null && !deleting, { editing = true }, { confirmingDelete = true }) { menuOpen = true }) {
        // Set off like a quote: the copy that went to Slack, beside the reply it came from.
        Row(Modifier.height(IntrinsicSize.Min)) {
          Box(Modifier.width(3.dp).fillMaxHeight().background(theme.border, RoundedCornerShape(2.dp)))
          MarkdownView(post.text, Modifier.padding(start = 10.dp), baseSize = 15)
        }
        DropdownMenu(menuOpen, { menuOpen = false }, containerColor = theme.surface) {
          DropdownMenuItem(
            text = { Text("Edit") }, leadingIcon = { Icon(ArgusIcon.pencil, null) },
            onClick = { menuOpen = false; error = null; editing = true },
          )
          DropdownMenuItem(
            text = { Text("Delete", color = theme.error) }, leadingIcon = { Icon(ArgusIcon.trash, null, tint = theme.error) },
            onClick = { menuOpen = false; confirmingDelete = true },
          )
        }
      }
      SlackPostFooter(post, deleting)
      error?.let { Text(it, color = theme.error, style = ArgusTheme.typography.footnote) }
    }
  }

  if (confirmingDelete && actions != null) {
    ConfirmDialog(
      "Delete this message from Slack?", "Delete",
      onConfirm = {
        deleting = true
        error = null
        env.scope.launch {
          error = actions.delete(post)
          deleting = false
        }
      },
      onDismiss = { confirmingDelete = false },
      message = "It's removed for everyone in the Slack thread.",
      destructive = true,
    )
  }
}

/** Under the post: where it went, whether it was edited, and when. */
@Composable
private fun SlackPostFooter(post: SlackPostRef, deleting: Boolean) {
  val theme = ArgusTheme.colors
  val muted = theme.textMuted
  Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(ArgusIcon.slack, null, Modifier.size(12.dp), tint = muted)
    val label = when {
      deleting -> "Deleting from Slack"
      post.editedAt != null -> "Sent to Slack · edited"
      else -> "Sent to Slack"
    }
    Text(label, color = muted, style = argusFont(11))
    Text(
      DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(post.at.toLong())),
      color = muted.copy(alpha = muted.alpha * 0.7f), style = argusFont(11),
    )
  }
}

/** The post's text in place: Save (Ctrl or Cmd+Enter) sends it to Slack, Cancel (Esc) leaves it. */
@Composable
internal fun SlackPostEditor(post: SlackPostRef, actions: SlackPostActions, onDone: () -> Unit) {
  val theme = ArgusTheme.colors
  val scope = transcriptEnvironment.scope
  var draft by rememberSaveable(post.messageId, post.text) { mutableStateOf(post.text) }
  var saving by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val focus = remember { FocusRequester() }
  LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
  val canSave = !saving && draft.isNotBlank() && draft.trim() != post.text.trim()

  fun save() {
    if (!canSave) return
    saving = true
    error = null
    scope.launch {
      val failure = actions.edit(post, draft.trim())
      saving = false
      if (failure == null) onDone() else error = failure
    }
  }

  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    ThemedTextField(
      draft, { draft = it }, "Message",
      Modifier.fillMaxWidth().focusRequester(focus).onPreviewKeyEvent { event ->
        if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
        when {
          event.key == Key.Enter && (event.isCtrlPressed || event.isMetaPressed) -> { save(); true }
          event.key == Key.Escape -> { onDone(); true }
          else -> false
        }
      },
      multiline = true, lines = 2..12, enabled = !saving,
    )
    error?.let { Text(it, color = theme.error, style = ArgusTheme.typography.footnote) }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), modifier = Modifier.fillMaxWidth()) {
      Btn("Cancel", tone = ButtonTone.Ghost, small = true, hugs = true, enabled = !saving, onClick = onDone)
      Btn(if (saving) "Saving" else "Save", small = true, hugs = true, busy = saving, enabled = canSave, onClick = ::save)
    }
  }
}

/** Right-click on a desktop, long press on a phone; TalkBack gets the actions by name. */
@OptIn(ExperimentalFoundationApi::class)
private fun Modifier.postMenu(enabled: Boolean, edit: () -> Unit, delete: () -> Unit, open: () -> Unit): Modifier = composed {
  if (!enabled) return@composed this
  val haptics = LocalHapticFeedback.current
  val show by rememberUpdatedState(open)
  this
    .semantics {
      customActions = listOf(
        CustomAccessibilityAction("Edit") { edit(); true },
        CustomAccessibilityAction("Delete") { delete(); true },
      )
    }
    .pointerInput(Unit) {
      awaitPointerEventScope {
        while (true) {
          val event = awaitPointerEvent()
          if (event.type == PointerEventType.Press && event.buttons.isSecondaryPressed) {
            event.changes.forEach { it.consume() }
            show()
          }
        }
      }
    }
    .combinedClickable(
      interactionSource = remember { MutableInteractionSource() },
      indication = null,
      onClick = {},
      onLongClickLabel = "Message actions",
      onLongClick = {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        open()
      },
    )
}
