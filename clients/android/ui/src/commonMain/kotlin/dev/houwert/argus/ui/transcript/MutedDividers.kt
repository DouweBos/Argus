package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.kit.protocol.generated.RemoteMessageNote
import dev.houwert.argus.kit.protocol.generated.RemoteMessageNoteKind
import dev.houwert.argus.kit.protocol.generated.RemoteMessageWake
import dev.houwert.argus.kit.protocol.generated.RemoteMessageWakeReason
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A turn the agent took with nobody sending it anything: a rule and why it woke up. */
@Composable
fun WakeDivider(wake: RemoteMessageWake, label: String, modifier: Modifier = Modifier) {
  val icon = when (wake.reason) {
    RemoteMessageWakeReason.scheduled -> Icon.clock
    RemoteMessageWakeReason.message -> Icon.chat
    RemoteMessageWakeReason.agent, RemoteMessageWakeReason.command, RemoteMessageWakeReason.task -> Icon.check
    else -> Icon.refresh
  }
  MutedDivider(icon, label, modifier)
}

/**
 * A muted note from the host or an embedder ("Continuing at 14:00"), drawn like a divider, never as a
 * reply. One with a route ("Sent to @reviewer") opens it when tapped.
 */
@Composable
fun NoteDivider(note: RemoteMessageNote, label: String, modifier: Modifier = Modifier) {
  val icon = when (note.kind) {
    RemoteMessageNoteKind.limit -> Icon.usage
    RemoteMessageNoteKind.account -> Icon.person
    else -> Icon.details
  }
  val open = LocalOpenEntityLink.current
  val link = note.route?.let { EntityLink.parse("argus:/$it") }
  if (open != null && link != null) {
    MutedDivider(icon, label, modifier.argusClickable(rememberInteraction(), label = label) { open(link) })
  } else {
    MutedDivider(icon, label, modifier)
  }
}

/** A long label wraps, centred, with the rules shrinking to a stub beside its first line. */
@Composable
internal fun MutedDivider(icon: ImageVector?, label: String, modifier: Modifier) {
  val theme = ArgusTheme.colors
  val style = argusFont(12, FontWeight.Medium)
  BoxWithConstraints(modifier.fillMaxWidth().padding(vertical = 4.dp)) {
    // Both rules keep a stub, the label takes the rest; spacing is 10dp around the icon and label.
    val labelMax = (maxWidth - RuleMin * 2 - (if (icon != null) 30.dp + 13.dp else 20.dp)).coerceAtLeast(0.dp)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
      FirstLine(style, Modifier.weight(1f).widthIn(min = RuleMin)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
      }
      if (icon != null) FirstLine(style) { Icon(icon, null, Modifier.size(13.dp), tint = theme.textMuted) }
      Text(
        label, Modifier.widthIn(max = labelMax), color = theme.textMuted,
        style = style, textAlign = TextAlign.Center,
      )
      FirstLine(style, Modifier.weight(1f).widthIn(min = RuleMin)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
      }
    }
  }
}

private val RuleMin = 16.dp

/** Centres [content] on one line of [style], so it sits beside the label's first line. */
@Composable
private fun FirstLine(style: TextStyle, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  Box(modifier, contentAlignment = Alignment.Center) {
    Text(" ", color = Color.Transparent, style = style)
    content()
  }
}
