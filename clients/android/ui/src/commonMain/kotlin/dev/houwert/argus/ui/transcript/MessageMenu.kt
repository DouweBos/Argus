package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.stores.ForkedChat
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.MessageForkTarget
import dev.houwert.argus.core.stores.fork
import dev.houwert.argus.core.stores.isOptimistic
import dev.houwert.argus.core.stores.rewind
import dev.houwert.argus.core.transcript.copyText
import dev.houwert.argus.core.transcript.editableText
import dev.houwert.argus.core.transcript.isDutyRun
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.ui.components.Field
import dev.houwert.argus.ui.components.FormSheet
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SegmentedControl
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** What a message's menu offers: a long press on a phone, a right-click on the desktop. */
enum class MessageMenuAction { Copy, Reply, Edit, Fork }

/**
 * The menu's wiring, from the screen that owns the transcript. Absent, messages have no menu.
 * [canChange]: edit and fork act on a live conversation the device may control; otherwise only copy.
 * [canReply]: there's a composer here to quote the message into.
 */
class MessageMenu(val canChange: Boolean, val canReply: Boolean = false, val perform: (MessageMenuAction, RemoteMessage) -> Unit)

/** The actions [menu] offers on [message]: copy and reply for any text, edit for your own and fork for both while live. */
internal fun menuActions(menu: MessageMenu?, message: RemoteMessage): List<MessageMenuAction> {
  if (menu == null || HostStore.isOptimistic(message.id) || message.isDutyRun) return emptyList()
  return buildList {
    if (message.copyText != null) add(MessageMenuAction.Copy)
    val chat = message.role == RemoteMessageRole.user || message.role == RemoteMessageRole.assistant
    if (menu.canReply && chat && message.copyText != null) add(MessageMenuAction.Reply)
    if (menu.canChange) {
      if (message.role == RemoteMessageRole.user) add(MessageMenuAction.Edit)
      add(MessageMenuAction.Fork)
    }
  }
}

internal val MessageMenuAction.label: String
  get() = when (this) {
    MessageMenuAction.Copy -> "Copy"
    MessageMenuAction.Reply -> "Reply"
    MessageMenuAction.Edit -> "Edit"
    MessageMenuAction.Fork -> "Fork from Here"
  }

internal val MessageMenuAction.icon: ImageVector
  get() = when (this) {
    MessageMenuAction.Copy -> Icon.copy
    MessageMenuAction.Reply -> Icon.reply
    MessageMenuAction.Edit -> Icon.pencil
    MessageMenuAction.Fork -> Icon.branch
  }

/** The desktop's right-click menu, as the Mac's lists it: reply first, and copy and edit name the message beside the text's own Copy. */
internal fun desktopMenuEntries(actions: List<MessageMenuAction>): List<Pair<MessageMenuAction, String>> =
  listOf(MessageMenuAction.Reply, MessageMenuAction.Copy, MessageMenuAction.Edit, MessageMenuAction.Fork)
    .filter { it in actions }
    .map {
      it to when (it) {
        MessageMenuAction.Copy -> "Copy Message"
        MessageMenuAction.Edit -> "Edit Message"
        else -> it.label
      }
    }

/**
 * [content] with the message's actions: a long press and a sheet on a phone, a right-click menu on
 * the desktop. Assistive tech gets them as named actions too, out of reach of either gesture.
 */
@Composable
internal fun MessageMenuArea(menu: MessageMenu?, message: RemoteMessage, content: @Composable () -> Unit) {
  val actions = remember(menu, message) { menuActions(menu, message) }
  if (actions.isEmpty() || menu == null) return content()
  val modifier = Modifier.semantics {
    customActions = actions.map { action -> CustomAccessibilityAction(action.label) { menu.perform(action, message); true } }
  }
  PlatformMessageMenuArea(actions, { menu.perform(it, message) }, modifier, content)
}

@Composable
internal expect fun PlatformMessageMenuArea(
  actions: List<MessageMenuAction>,
  onPick: (MessageMenuAction) -> Unit,
  modifier: Modifier,
  content: @Composable () -> Unit,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MessageActionsSheet(actions: List<MessageMenuAction>, onPick: (MessageMenuAction) -> Unit, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  val scope = rememberCoroutineScope()
  ModalBottomSheet(onDismiss, sheetState = state, containerColor = theme.bg, contentColor = theme.text) {
    Column(Modifier.navigationBarsPadding().padding(bottom = 8.dp)) {
      for (action in actions) {
        Row(
          Modifier.fillMaxWidth()
            .argusClickable(rememberInteraction(), label = action.label) {
              scope.launch { state.hide() }.invokeOnCompletion {
                onDismiss()
                onPick(action)
              }
            }
            .padding(horizontal = 20.dp, vertical = 14.dp),
          horizontalArrangement = Arrangement.spacedBy(14.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Icon(action.icon, null, Modifier.size(20.dp), tint = theme.textSecondary)
          Text(action.label, color = theme.text, style = argusFont(16))
        }
      }
    }
  }
}

/**
 * Edit one of your messages: the conversation rewinds to it and the edit is sent in its place,
 * everything after it discarded. [finished] says whether the host took it.
 */
@Composable
fun MessageEditSheet(
  host: HostStore,
  agentKey: String,
  message: RemoteMessage,
  onDismiss: () -> Unit,
  finished: (Boolean) -> Unit,
) {
  val theme = ArgusTheme.colors
  var draft by rememberSaveable(message.id) { mutableStateOf(message.editableText) }
  var working by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()
  val focus = remember { FocusRequester() }
  val trimmed = draft.trim()
  val unchanged = trimmed == message.editableText.trim()
  LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
  FormSheet(
    "Edit Message", onDismiss,
    confirmLabel = if (working) "Restoring" else "Edit & Restore",
    confirmEnabled = trimmed.isNotEmpty() && !unchanged && !working,
    onConfirm = {
      working = true
      error = null
      scope.launch {
        try {
          host.rewind(agentKey, message, trimmed)
          finished(true)
          onDismiss()
        } catch (failure: Exception) {
          finished(false)
          error = HostStore.describe(failure)
          working = false
        }
      }
    },
  ) {
    Field("MESSAGE", caption = "Replaces this message. The conversation rewinds to it and everything after it is discarded.") {
      ThemedTextField(draft, { draft = it }, "Message", Modifier.focusRequester(focus), multiline = true, lines = 4..16)
    }
    error?.let { Text(it, color = theme.error, style = ArgusTheme.typography.footnote) }
  }
}

/**
 * Fork the chat up to a message into a new agent: in a new session branched at that point, or
 * beside this one. [finished] gets where it went (null when the host refused) and which way.
 */
@Composable
fun MessageForkSheet(
  host: HostStore,
  agentKey: String,
  message: RemoteMessage,
  onDismiss: () -> Unit,
  finished: (ForkedChat?, MessageForkTarget) -> Unit,
) {
  val theme = ArgusTheme.colors
  var target by rememberSaveable { mutableStateOf(MessageForkTarget.Session) }
  var summary by rememberSaveable { mutableStateOf("") }
  var branch by rememberSaveable { mutableStateOf("") }
  var working by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()
  val canSubmit = !working && (target == MessageForkTarget.Agent || summary.isNotBlank())
  FormSheet(
    "Fork Chat", onDismiss,
    confirmLabel = if (working) "Forking" else "Fork",
    confirmEnabled = canSubmit,
    onConfirm = {
      working = true
      error = null
      val into = target
      scope.launch {
        try {
          val forked = host.fork(
            agentKey, message, into,
            description = if (into == MessageForkTarget.Session) summary else null,
            branch = if (into == MessageForkTarget.Session) branch else null,
          )
          onDismiss()
          finished(forked, into)
        } catch (failure: Exception) {
          finished(null, into)
          error = HostStore.describe(failure)
          working = false
        }
      }
    },
  ) {
    SegmentedControl(
      target, listOf(MessageForkTarget.Session to "New session", MessageForkTarget.Agent to "New agent here"),
    ) { target = it }
    if (target == MessageForkTarget.Session) {
      Field("DESCRIPTION", caption = "A fresh worktree branched from this point, with the chat up to this message.") {
        ThemedTextField(summary, { summary = it }, "What's this fork for?")
      }
      Field("BRANCH", caption = "Generated from the description when empty.") {
        ThemedTextField(branch, { branch = it }, "Branch", input = TextInput.Code)
      }
    } else {
      MutedText("A new agent in this session's worktree, with the chat up to this message.")
    }
    error?.let { Text(it, color = theme.error, style = ArgusTheme.typography.footnote) }
  }
}
