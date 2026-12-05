package dev.houwert.argus.desktop.code

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.LspText
import dev.houwert.argus.kit.protocol.generated.LspDiagnostic
import dev.houwert.argus.kit.protocol.generated.LspDiagnosticSeverity
import dev.houwert.argus.ui.code.CodeDecoration
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.theme.ArgusColors
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.MarkdownView

internal fun severityColor(severity: LspDiagnosticSeverity, theme: ArgusColors): Color = when (severity) {
  LspDiagnosticSeverity.error -> theme.error
  LspDiagnosticSeverity.warning -> theme.warning
  else -> theme.textMuted
}

/** Each diagnostic's range tinted and underlined in its severity's colour; an empty range marks one character. */
internal fun diagnosticDecorations(problems: List<LspDiagnostic>, text: String, theme: ArgusColors): List<CodeDecoration> =
  problems.map { d ->
    val start = LspText.offset(text, d.range.start)
    val end = LspText.offset(text, d.range.end).let { if (it <= start) minOf(start + 1, text.length) else it }
    val color = severityColor(d.severity, theme)
    CodeDecoration(start, end, SpanStyle(background = color.copy(alpha = 0.16f), textDecoration = TextDecoration.Underline))
  }

/** The file's problems, counted in a strip that opens into the list; a row jumps to its line. */
@Composable
internal fun ProblemsBar(problems: List<LspDiagnostic>, text: String, goToLine: (Int) -> Unit) {
  val theme = ArgusTheme.colors
  var open by remember { mutableStateOf(false) }
  if (problems.isEmpty()) return
  val errors = problems.count { it.severity == LspDiagnosticSeverity.error }
  val warnings = problems.count { it.severity == LspDiagnosticSeverity.warning }
  Column(Modifier.fillMaxWidth().background(theme.bgSecondary)) {
    val interaction = rememberInteraction()
    Row(
      Modifier.fillMaxWidth().argusClickable(interaction, label = "Problems", ripple = false) { open = !open }.padding(horizontal = 12.dp, vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(10.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Dot(theme.error)
      Text("$errors", color = theme.textSecondary, style = argusFont(12))
      Dot(theme.warning)
      Text("$warnings", color = theme.textSecondary, style = argusFont(12))
      Text(if (open) "Hide problems" else "Show problems", color = theme.textMuted, style = argusFont(12))
    }
    if (open) {
      Column(Modifier.heightIn(max = 180.dp).verticalScroll(rememberScrollState())) {
        for (d in problems.sortedBy { it.range.start.line }) {
          val rowInteraction = rememberInteraction()
          val line = d.range.start.line.toInt() + 1
          Row(
            Modifier.fillMaxWidth().argusClickable(rowInteraction, label = d.message, ripple = false) { goToLine(line) }
              .background(if (rowInteraction.hovered) theme.bgHover else Color.Transparent)
              .padding(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Dot(severityColor(d.severity, theme))
            Text("$line", color = theme.textMuted, style = argusFont(12, mono = true))
            Text(d.message, Modifier.weight(1f), color = theme.text, style = argusFont(12), maxLines = 2, overflow = TextOverflow.Ellipsis)
            d.source?.let { Text(it, color = theme.textMuted, style = argusFont(11)) }
          }
        }
      }
    }
  }
}

@Composable
private fun Dot(color: Color) {
  androidx.compose.foundation.layout.Box(Modifier.size(7.dp).background(color, CircleShape))
}

/** What the language server says about the symbol under the pointer. */
@Composable
internal fun HoverCard(markdown: String, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Column(
    modifier.widthIn(max = 520.dp).heightIn(max = 260.dp)
      .background(theme.surface, RoundedCornerShape(8.dp)).border(1.dp, theme.border, RoundedCornerShape(8.dp))
      .verticalScroll(rememberScrollState()).padding(10.dp),
  ) {
    MarkdownView(markdown, baseSize = 12)
  }
}
