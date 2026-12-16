package dev.houwert.argus.ui.assistant

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/** What the assistant is for, until the first message. Every platform's empty chat says this. */
@Composable
fun AssistantGreeting(modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Box(modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
    Column(
      Modifier.widthIn(max = 360.dp),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      Icon(Icon.assistant, null, Modifier.size(28.dp), tint = theme.accent)
      Text("Argus Assistant", color = theme.text, style = argusFont(17, FontWeight.SemiBold))
      Text(AssistantGreetingCopy.LINE, color = theme.textMuted, style = argusFont(13), textAlign = TextAlign.Center)
      Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (example in AssistantGreetingCopy.EXAMPLES) Text(example, color = theme.textMuted, style = argusFont(12))
      }
    }
  }
}

/** The Mac's greeting words, shared so every platform says the same. */
object AssistantGreetingCopy {
  const val LINE = "Change a setting, ask how something works, or find a screen."
  val EXAMPLES = listOf(
    "“Switch to the light theme”",
    "“Make the editor font 14”",
    "“Where do I turn off finished banners?”",
  )
}

/** The chat couldn't open: why, and Try again, never an endless spinner. */
@Composable
fun AssistantOpenFailed(message: String, modifier: Modifier = Modifier, onRetry: () -> Unit) {
  Column(modifier.fillMaxSize().padding(12.dp)) {
    Banner(
      message, tone = Tone.Danger, title = "Couldn't open the assistant",
      actionLabel = "Try again", actionTone = ButtonTone.Primary, onAction = onRetry,
    )
  }
}

/** A device that may only look can't talk to the assistant. */
@Composable
fun AssistantNeedsControl(modifier: Modifier = Modifier) {
  EmptyState(Icon.lock, "Needs control", modifier, body = "This device can watch but not change settings on this computer.")
}
