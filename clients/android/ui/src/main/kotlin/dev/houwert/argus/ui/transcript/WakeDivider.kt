package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.RemoteMessageWake
import dev.houwert.argus.kit.protocol.generated.RemoteMessageWakeReason
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A turn the agent took with nobody sending it anything: a rule and why it woke up. */
@Composable
fun WakeDivider(wake: RemoteMessageWake, label: String, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val icon = when (wake.reason) {
    RemoteMessageWakeReason.scheduled -> Icon.clock
    RemoteMessageWakeReason.message -> Icon.chat
    RemoteMessageWakeReason.agent, RemoteMessageWakeReason.command, RemoteMessageWakeReason.task -> Icon.check
    else -> Icon.refresh
  }
  Row(
    modifier.fillMaxWidth().padding(vertical = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.weight(1f).height(1.dp).background(theme.border))
    Icon(icon, null, Modifier.size(13.dp), tint = theme.textMuted)
    Text(
      label, Modifier.weight(1f, fill = false), color = theme.textMuted,
      style = argusFont(12, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
    Box(Modifier.weight(1f).height(1.dp).background(theme.border))
  }
}
