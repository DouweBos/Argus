package dev.houwert.argus.ui.composer

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.stores.MessageQuote
import dev.houwert.argus.core.transcript.copyText
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.QuoteBlock
import kotlinx.coroutines.launch

// Replying to a message (the quote chip) and switching a running chat's runner in place.

/** Quotes [message]'s whole text in the next send; nothing to quote leaves the chip as it was. */
fun ComposerModel.reply(message: RemoteMessage) {
  val text = message.copyText ?: return
  _quote.value = MessageQuote(message.id, text)
  _quoteRole.value = message.role
}

fun ComposerModel.clearQuote() {
  _quote.value = null
  _quoteRole.value = null
}

/** Who the chip quotes. */
val ComposerModel.quoteAuthor: String?
  get() = when (_quoteRole.value) {
    RemoteMessageRole.user -> "You"
    RemoteMessageRole.assistant -> "Agent"
    else -> null
  }

/** A runner switch the host holds until the running reply finishes. */
data class PendingRunnerSwitch(val runnerId: String, val name: String)

/** Moves this chat to [runnerId] on [model] (null: its default); the same agent, tab and transcript. */
fun ComposerModel.switchRunner(runnerId: String, model: String?) {
  val target = host.runners.value.firstOrNull { it.id == runnerId } ?: return
  scope.launch {
    val deferred = host.switchRunner(agentId, runnerId, model) ?: return@launch
    _pendingSwitch.value = if (deferred) PendingRunnerSwitch(runnerId, target.displayName) else null
  }
}

/** "Switches to Codex when this reply finishes", until the agent is on it. */
val ComposerModel.runnerSwitchHint: String?
  get() {
    val pending = _pendingSwitch.value ?: return null
    if (status?.runnerId == pending.runnerId) return null
    return "Switches to ${pending.name} when this reply finishes"
  }

/** The pending quote above the field, with a way to drop it. */
@Composable
fun ComposerQuoteChip(composer: ComposerModel, modifier: Modifier = Modifier) {
  composer.observe()
  val quote = composer.quote.value ?: return
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    QuoteBlock(quote.text, composer.quoteAuthor, Modifier.weight(1f))
    FlatIconButton(Icon.close, "Remove quote", size = 26.dp) { composer.clearQuote() }
  }
}

/** The deferred runner switch's line above the card. */
@Composable
fun RunnerSwitchHint(composer: ComposerModel, modifier: Modifier = Modifier) {
  composer.observe()
  val hint = composer.runnerSwitchHint ?: return
  Text(hint, modifier.padding(horizontal = 12.dp), color = ArgusTheme.colors.textMuted, style = argusFont(12))
}
