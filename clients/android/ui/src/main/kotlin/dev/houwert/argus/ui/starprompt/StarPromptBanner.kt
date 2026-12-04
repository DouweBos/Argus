package dev.houwert.argus.ui.starprompt

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import dev.houwert.argus.kit.protocol.generated.StarPromptAction
import dev.houwert.argus.kit.protocol.generated.StarPromptOutcome
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.composer.ComposerHost
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class StarPromptPhase { Asking, Starring, Thanked }

/** Above the composer once the host says it's due: asks once for a star on GitHub. */
@Composable
fun StarPromptBanner(host: ComposerHost) {
  val due by host.starPromptDue.collectAsState()
  val scope = rememberCoroutineScope()
  val uri = LocalUriHandler.current
  var phase by remember { mutableStateOf(StarPromptPhase.Asking) }

  if (phase == StarPromptPhase.Thanked) {
    LaunchedEffect(Unit) {
      delay(4_000)
      phase = StarPromptPhase.Asking
    }
    StarPromptCard(phase, onStar = {}, onDismiss = { phase = StarPromptPhase.Asking })
    return
  }
  if (!due || !host.hasControl) return
  LaunchedEffect(Unit) { host.respondStarPrompt(StarPromptAction.shown) }
  StarPromptCard(
    phase,
    onStar = {
      phase = StarPromptPhase.Starring
      scope.launch {
        val response = host.respondStarPrompt(StarPromptAction.star)
        phase = if (response?.outcome == StarPromptOutcome.starred) StarPromptPhase.Thanked else StarPromptPhase.Asking
        if (response?.outcome == StarPromptOutcome.openedRepo && !response.opened) uri.openUri(response.url)
      }
    },
    onDismiss = { scope.launch { host.respondStarPrompt(StarPromptAction.dismiss) } },
  )
}

/** The star prompt's look, apart from the host. */
@Composable
fun StarPromptCard(phase: StarPromptPhase, onStar: () -> Unit, onDismiss: () -> Unit) {
  when (phase) {
    StarPromptPhase.Asking -> Banner(
      "A star on GitHub helps other developers find it.", tone = Tone.Accent, title = "Enjoying Argus?",
      actionLabel = "Star on GitHub", actionTone = ButtonTone.Primary, onAction = onStar, onDismiss = onDismiss,
    )
    StarPromptPhase.Starring -> Banner("Starring Argus on GitHub", tone = Tone.Accent, title = "Enjoying Argus?")
    StarPromptPhase.Thanked -> Banner("Thanks for the star.", tone = Tone.Success, onDismiss = onDismiss)
  }
}
