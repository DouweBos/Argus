package dev.houwert.argus.ui.sessions

import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.PauseOutcome
import dev.houwert.argus.core.stores.pauseSession
import dev.houwert.argus.core.stores.resumeSession
import dev.houwert.argus.kit.protocol.canPause
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.isPaused
import dev.houwert.argus.ui.icons.Icon as Glyph
import dev.houwert.argus.ui.session.PauseRefusedDialog
import dev.houwert.argus.ui.theme.ArgusTheme

/** Pause on a session that can be paused, Resume on a paused one; nothing while either runs. */
@Composable
fun PauseMenuItem(session: RemoteSession, onPause: () -> Unit, onResume: () -> Unit) {
  val tint = ArgusTheme.colors.textSecondary
  when {
    session.canPause -> DropdownMenuItem({ Text("Pause") }, onPause, leadingIcon = { Icon(Glyph.pauseSession, null, tint = tint) })
    session.isPaused && session.pauseTransition == null ->
      DropdownMenuItem({ Text("Resume") }, onResume, leadingIcon = { Icon(Glyph.resumeSession, null, tint = tint) })
  }
}

/**
 * Asks the computer to pause or resume [session] while composed, then dismisses; a refused pause stays
 * up as "Can't pause" with its reasons. Lives in the screen, so a closing menu doesn't cancel the request.
 */
@Composable
fun PauseSessionRequest(host: HostStore, session: RemoteSession, resume: Boolean, onDismiss: () -> Unit) {
  var refused by remember(session.id) { mutableStateOf<List<String>?>(null) }
  LaunchedEffect(session.id, resume) {
    if (resume) {
      host.resumeSession(session)
      onDismiss()
    } else {
      when (val outcome = host.pauseSession(session)) {
        is PauseOutcome.Refused -> refused = outcome.messages
        else -> onDismiss()
      }
    }
  }
  refused?.let { PauseRefusedDialog(session, it, onDismiss) }
}
