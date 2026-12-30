package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.core.stores.respond
import dev.houwert.argus.core.transcript.SimpleTranscript
import dev.houwert.argus.kit.util.PendingForm
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** For people who don't read code: tool calls fold into a friendly line per turn. An embedder's choice; Argus leaves it off. */
val LocalTranscriptSimple = staticCompositionLocalOf { false }

/** A turn's work in one quiet line: what it's doing now, or what it did once done. */
@Composable
fun SimpleStepsRow(working: Boolean, labels: List<String>, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Row(
    modifier.heightIn(min = 28.dp).semantics(mergeDescendants = true) { contentDescription = labels.joinToString(", ") },
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.size(20.dp).clip(CircleShape).background(if (working) theme.accentSoft else theme.successSoft), contentAlignment = Alignment.Center) {
      if (working) {
        CircularProgressIndicator(Modifier.size(11.dp), color = theme.accent, strokeWidth = 1.5.dp)
      } else {
        Icon(Icon.check, null, Modifier.size(12.dp), tint = theme.success)
      }
    }
    Text(
      labels.joinToString(" · "),
      color = if (working) theme.textSecondary else theme.textMuted,
      style = argusFont(13, FontWeight.Medium),
    )
  }
}

/** The agent's own look at the result, large enough to see; a tap opens it full size. */
@Composable
fun SimpleScreenshot(image: ChatImageRef, modifier: Modifier = Modifier) {
  TranscriptImage(image, modifier, maxHeight = 320.dp)
}

/** A decision in plain words: questions, plans and secrets keep their forms; anything else asks to go ahead. */
@Composable
fun SimpleDecision(decision: SimpleTranscript.Item.Decision, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val env = transcriptEnvironment
  val call = decision.call
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  Column(
    modifier.fillMaxWidth().clip(shape).background(theme.warningSoft).padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    if (PendingForm.of(call.name, call.input) == PendingForm.Buttons) {
      Text("Can I go ahead and ${decision.action}?", color = theme.text, style = argusFont(15, FontWeight.Medium))
      fun respond(decision: String) {
        env.scope.launch { env.host.respond(env.agentKey, call.id, decision, null) }
      }
      FlowRow(packed = true) {
        Btn("Go ahead", small = true, hugs = true) { respond("allow") }
        Btn("Not now", tone = ButtonTone.Secondary, small = true, hugs = true) { respond("deny") }
      }
    } else {
      PendingCallForm(call, showsTitle = false)
    }
  }
}
