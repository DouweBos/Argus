package dev.houwert.argus.app.screens.git

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.kit.protocol.generated.CiArtifact
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.CiArtifactRow
import dev.houwert.argus.ui.theme.Tone
import kotlinx.coroutines.launch

/** How it went: saved where the user picked, refused with the computer's reason, or cancelled. */
sealed interface ArtifactSave {
  data class Saved(val message: String) : ArtifactSave
  data class Failed(val message: String) : ArtifactSave
  data object Cancelled : ArtifactSave
}

/** The app's way to keep an artifact: the phone's Files picker, the desktop's save dialog. */
fun interface ArtifactSaver {
  suspend fun save(store: ActionsStore, artifact: CiArtifact): ArtifactSave
}

/** The zip's file name, as a save dialog should suggest it. */
fun artifactFileName(name: String): String = if (name.endsWith(".zip", ignoreCase = true)) name else "$name.zip"

/** The run's artifacts, each downloadable while it hasn't expired; a refusal offers GitHub instead. */
@Composable
internal fun ArtifactsCard(store: ActionsStore, run: CiRun, artifacts: List<CiArtifact>, saver: ArtifactSaver?, openExternal: (String) -> Unit) {
  val scope = rememberCoroutineScope()
  var busy by remember(run.id) { mutableStateOf<Double?>(null) }
  var outcome by remember(run.id) { mutableStateOf<ArtifactSave?>(null) }
  when (val shown = outcome) {
    is ArtifactSave.Saved -> Banner(shown.message, tone = Tone.Success, onDismiss = { outcome = null })
    is ArtifactSave.Failed -> Banner(
      shown.message, tone = Tone.Danger, actionLabel = "Open on GitHub",
      onAction = { openExternal(run.url) }, onDismiss = { outcome = null },
    )
    else -> Unit
  }
  Card {
    for (artifact in artifacts) {
      CiArtifactRow(
        artifact, busy = busy == artifact.id,
        onDownload = saver?.takeIf { busy == null }?.let { save ->
          {
            busy = artifact.id
            outcome = null
            scope.launch {
              outcome = save.save(store, artifact).takeUnless { it == ArtifactSave.Cancelled }
              busy = null
            }
          }
        },
      )
    }
  }
}
