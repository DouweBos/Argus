package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.assistant.AssistantChangeSummary
import dev.houwert.argus.kit.protocol.generated.AssistantChange
import dev.houwert.argus.core.stores.catchUpAssistantChange
import dev.houwert.argus.core.stores.ensureAssistantChange
import dev.houwert.argus.core.stores.undoAssistantChange
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** The assistant's change to a setting, automation, teammate, blueprint or widget, shown as what changed with an Undo that puts it all back. */
@Composable
internal fun AssistantChangeCard(change: AssistantChangeSummary) {
  val line = change.line
  if (line != null) {
    AssistantChangeLine(change, line)
    return
  }
  val env = transcriptEnvironment
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  val changes by env.host.assistantChanges.collectAsState()
  val undoingIds by env.host.assistantUndoing.collectAsState()
  val known = changes[change.id]
  val undone = known?.undone == true
  val undoing = change.id in undoingIds
  // A project agent's card shows outside the assistant's chat, where nothing loaded its Undo.
  LaunchedEffect(change.id) { if (change.undoable) env.host.ensureAssistantChange(change.id) }
  Column(
    Modifier.fillMaxWidth().clip(shape).background(theme.accentSoft).border(1.dp, theme.accentBorder, shape).padding(11.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      val icon = when (change.kind) {
        "automation" -> Icon.automations
        "teammate" -> Icon.teammates
        "blueprint" -> Icon.pencil
        "widget" -> Icon.widgets
        else -> Icon.settings
      }
      Icon(icon, null, Modifier.size(12.dp), tint = theme.accent)
      Text(change.title, color = theme.accent, style = argusFont(11, FontWeight.SemiBold), maxLines = 1)
      val subject = change.subject
      if (subject != null) {
        Text(subject, Modifier.weight(1f), color = theme.textMuted, style = argusFont(11), maxLines = 1, overflow = TextOverflow.Ellipsis)
      } else {
        Spacer(Modifier.weight(1f))
      }
      CatchUpButton(change, known, ButtonTone.Secondary)
      when {
        undone -> Badge("undone")
        // Undo lives in the host's memory; a change from before a restart can't be.
        known != null && change.undoable && known.undoable -> Btn(
          "Undo", tone = ButtonTone.Secondary, small = true, icon = Icon.undo, hugs = true, busy = undoing, enabled = !undoing,
        ) { env.scope.launch { env.host.undoAssistantChange(change.id) } }
      }
    }
    change.rows.forEach { row ->
      Row(
        Modifier.semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          row.label, Modifier.weight(1f), color = theme.text, style = argusFont(13, FontWeight.Medium),
          maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        row.before?.let { before ->
          Text(
            before, color = theme.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis,
            style = argusFont(13).copy(textDecoration = if (undone) null else TextDecoration.LineThrough),
          )
          Icon(Icon.arrowRight, null, Modifier.size(11.dp), tint = theme.textMuted)
        }
        Text(
          row.after, color = if (undone) theme.textMuted else theme.text, maxLines = 1, overflow = TextOverflow.Ellipsis,
          style = argusFont(13, FontWeight.SemiBold).copy(textDecoration = if (undone) TextDecoration.LineThrough else null),
        )
      }
    }
    known?.widget?.takeIf { change.kind == "widget" && change.action != "delete" }?.let { AssistantWidgetPreview(it, undone) }
  }
}

/** A teammate's change to itself as one line with Undo; it reads "Undone" once taken back. */
@Composable
private fun AssistantChangeLine(change: AssistantChangeSummary, line: String) {
  val env = transcriptEnvironment
  val theme = ArgusTheme.colors
  val changes by env.host.assistantChanges.collectAsState()
  val undoingIds by env.host.assistantUndoing.collectAsState()
  val known = changes[change.id]
  val undone = known?.undone == true
  val undoing = change.id in undoingIds
  // A teammate's conversation never opened the Assistant, which is what reads the changes.
  LaunchedEffect(change.id) { env.host.ensureAssistantChange(change.id) }
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(if (change.kind == "automation") Icon.automations else Icon.teammates, null, Modifier.size(12.dp), tint = theme.accent)
    Text(
      line, Modifier.weight(1f), color = if (undone) theme.textMuted else theme.text, maxLines = 2, overflow = TextOverflow.Ellipsis,
      style = argusFont(13).copy(textDecoration = if (undone) TextDecoration.LineThrough else null),
    )
    CatchUpButton(change, known, ButtonTone.Ghost)
    when {
      undone -> Text("Undone", color = theme.textMuted, style = argusFont(12, FontWeight.Medium))
      known != null && change.undoable && known.undoable -> Btn(
        "Undo", tone = ButtonTone.Ghost, small = true, icon = Icon.undo, hugs = true, busy = undoing, enabled = !undoing,
      ) { env.scope.launch { env.host.undoAssistantChange(change.id) } }
    }
  }
}

/** A follow's Catch up: a button until its run starts, then a link to that run. */
@Composable
private fun CatchUpButton(change: AssistantChangeSummary, known: AssistantChange?, tone: ButtonTone) {
  val env = transcriptEnvironment
  val catchingUpIds by env.host.assistantCatchingUp.collectAsState()
  when (val state = change.catchUpState(known)) {
    null -> Unit
    AssistantChangeSummary.CatchUpState.Offered -> {
      val busy = change.id in catchingUpIds
      Btn("Catch up", tone = tone, small = true, icon = Icon.history, hugs = true, busy = busy, enabled = !busy) {
        env.scope.launch { env.host.catchUpAssistantChange(change.id) }
      }
    }
    is AssistantChangeSummary.CatchUpState.Started -> env.openAutomationRun?.let { open ->
      Btn("View run", tone = ButtonTone.Ghost, small = true, icon = Icon.arrowRight, hugs = true) { open(state.automationId, state.runId) }
    }
  }
}
