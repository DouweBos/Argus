package dev.houwert.argus.ui.automations

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationSentence
import dev.houwert.argus.core.automations.AutomationStatusLine
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/** The Overview's header: the icon tile (or the owning teammate's avatar), the name, and what it does. */
@Composable
fun AutomationOverviewHeader(
  name: String,
  sentence: AutomationSentence?,
  onLink: (AutomationSection) -> Unit,
  leading: @Composable () -> Unit = { AutomationIconTile() },
) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.Top) {
    leading()
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Text(name, color = ArgusTheme.colors.text, style = ArgusTheme.typography.title2)
      if (sentence != null) LinkedSentence(sentence, onLink)
    }
  }
}

/** A standalone automation's glyph, on an accent tile. */
@Composable
fun AutomationIconTile() {
  val theme = ArgusTheme.colors
  Box(Modifier.size(44.dp).background(theme.accentSoft, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
    Icon(Icon.automations, null, Modifier.size(24.dp), tint = theme.accent)
  }
}

/** The sentence with its settings parts as links to their page. */
@Composable
fun LinkedSentence(sentence: AutomationSentence, onLink: (AutomationSection) -> Unit, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val linkStyle = TextLinkStyles(SpanStyle(color = theme.accent))
  val text = buildAnnotatedString {
    for (part in sentence.parts) {
      val page = part.page
      if (page == null) append(part.text) else withLink(LinkAnnotation.Clickable(page.rawValue, linkStyle) { onLink(page) }) { append(part.text) }
    }
  }
  Text(text, modifier, color = theme.textSecondary, style = argusFont(15))
}

/** The status line under the header, with its one trailing action. [upcoming] is what hovering a scheduled line shows. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AutomationStatusRow(
  line: AutomationStatusLine,
  onAction: ((AutomationStatusLine.Action) -> Unit)?,
  upcoming: List<String> = emptyList(),
) {
  val theme = ArgusTheme.colors
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    when (line.state) {
      is AutomationStatusLine.State.Running -> StatusDot(Tone.Accent, pulse = true)
      is AutomationStatusLine.State.Failed -> Icon(Icon.warning, null, Modifier.size(16.dp), tint = theme.warning)
      AutomationStatusLine.State.Paused -> Icon(Icon.pauseSession, null, Modifier.size(16.dp), tint = theme.textMuted)
      else -> Icon(Icon.clock, null, Modifier.size(16.dp), tint = theme.textSecondary)
    }
    val label = @Composable {
      Text(line.text, color = if (line.isWarning) theme.warning else theme.textSecondary, style = argusFont(14), maxLines = 2)
    }
    Box(Modifier.weight(1f)) {
      if (upcoming.isEmpty()) {
        label()
      } else {
        TooltipBox(
          TooltipDefaults.rememberPlainTooltipPositionProvider(),
          { PlainTooltip { Text(upcoming.joinToString("\n")) } },
          rememberTooltipState(),
        ) { label() }
      }
    }
    val action = line.action
    if (action != null && onAction != null) {
      Btn(statusActionLabel(action), tone = ButtonTone.Secondary, small = true, hugs = true) { onAction(action) }
    }
  }
}

fun statusActionLabel(action: AutomationStatusLine.Action): String = when (action) {
  is AutomationStatusLine.Action.Open -> "Open"
  AutomationStatusLine.Action.TurnOn -> "Turn On"
  is AutomationStatusLine.Action.OpenRun -> "Open Run"
}

/** What a never-run automation's first run will do, Run Now, and what it otherwise waits for. */
@Composable
fun AutomationFirstRunCard(firstRun: String, waitFor: String?, canRun: Boolean, starting: Boolean, onRunNow: () -> Unit) {
  Card {
    Text("First run", color = ArgusTheme.colors.text, style = ArgusTheme.typography.headline)
    Text(firstRun, color = ArgusTheme.colors.textSecondary, style = argusFont(15))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
      if (canRun) {
        Btn(if (starting) "Starting" else "Run Now", hugs = true, icon = Icon.play, busy = starting, enabled = !starting, onClick = onRunNow)
      }
      if (waitFor != null) MutedText(waitFor)
    }
  }
}

/** A section heading on the Overview, with an optional count. */
@Composable
fun OverviewSectionTitle(title: String, count: Int? = null) {
  val theme = ArgusTheme.colors
  Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(title, color = theme.text, style = ArgusTheme.typography.headline)
    if (count != null) Text("$count", color = theme.textMuted, style = argusFont(15))
  }
}
