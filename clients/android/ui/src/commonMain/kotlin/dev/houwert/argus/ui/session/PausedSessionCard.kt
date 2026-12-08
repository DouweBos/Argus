package dev.houwert.argus.ui.session

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.sessions.SessionActivity
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionPauseTransition
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.icons.Icon as Glyph
import dev.houwert.argus.ui.theme.ArgusTheme

object PauseText {
  const val BODY = "Its folder was removed to free up space; everything in it is on the remote."
  const val RESUME_HINT = "Resume checks its branch out again and runs the project's setup."
  /** Why a file-needing tool is off on a paused session. */
  const val NEEDS_RESUME = "Paused: resume it to use its files, terminals and git."

  fun refusedTitle(session: RemoteSession) = "Can't pause ${SessionActivity.title(session)}"

  fun title(session: RemoteSession): String = session.pausedAt?.let { "Paused ${Labels.timeAgo(it)}" } ?: "Paused"
}

/**
 * Where a paused session's chat would be: why its folder is gone, why the last pause or resume
 * failed, and Resume. While pausing or resuming it shows the progress instead.
 */
@Composable
fun PausedSessionCard(session: RemoteSession, hasControl: Boolean, resume: suspend () -> Unit, modifier: Modifier = Modifier) {
  // Above the early return, so the resume call outlives the card switching to "Resuming…".
  val action = rememberBusyAction()
  val transition = session.pauseTransition
  if (transition != null) {
    val resuming = transition == RemoteSessionPauseTransition.resuming
    ProgressCard(
      title = if (resuming) "Resuming…" else "Pausing…",
      stepLine = "",
      fraction = null,
      lines = listOf(if (resuming) "Checking out ${session.branch}" else "Removing its folder; ${session.branch} stays on the remote"),
      modifier = modifier,
    )
    return
  }
  val theme = ArgusTheme.colors
  Card(modifier) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      Icon(Glyph.pauseSession, null, Modifier.size(18.dp), tint = theme.textSecondary)
      Text(PauseText.title(session), style = ArgusTheme.typography.headline, color = theme.text)
    }
    Text(PauseText.BODY, style = ArgusTheme.typography.subheadline, color = theme.textSecondary)
    session.pauseError?.takeIf { it.isNotBlank() }?.let { error ->
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(Glyph.warning, null, Modifier.size(14.dp).padding(top = 2.dp), tint = theme.error)
        Text(error, style = ArgusTheme.typography.footnote, color = theme.error)
      }
    }
    if (hasControl) {
      Btn("Resume", icon = Glyph.resumeSession, hugs = true, busy = action.busy, enabled = !action.busy) { action.run(resume) }
      Text(PauseText.RESUME_HINT, style = ArgusTheme.typography.footnote, color = theme.textMuted)
    }
  }
}

/** "Can't pause <name>": every reason the computer gave, one per line. */
@Composable
fun PauseRefusedDialog(session: RemoteSession, messages: List<String>, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = theme.surface,
    title = { Text(PauseText.refusedTitle(session), color = theme.text, style = ArgusTheme.typography.headline) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        messages.forEach { Text(it, color = theme.textSecondary, style = ArgusTheme.typography.subheadline) }
      }
    },
    confirmButton = { Btn("OK", tone = ButtonTone.Primary, small = true, hugs = true, onClick = onDismiss) },
  )
}
