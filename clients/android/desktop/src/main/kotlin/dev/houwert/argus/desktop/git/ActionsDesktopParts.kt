package dev.houwert.argus.desktop.git

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.screens.git.ArtifactSave
import dev.houwert.argus.app.screens.git.ArtifactSaver
import dev.houwert.argus.app.screens.git.WorkflowFileView
import dev.houwert.argus.app.screens.git.artifactFileName
import dev.houwert.argus.core.ci.ActionsStore
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.CiWorkflowFileHeader
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.ui.icons.Icon
import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The workflow file in the route, read-only, at the commit it was opened for. */
@Composable
internal fun WorkflowFilePane(store: ActionsStore, route: GitRoute.ActionsWorkflowFile, go: (GitRoute) -> Unit) {
  Column(Modifier.fillMaxSize()) {
    Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
      Btn("Runs", tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icon.chevronLeft) { go(GitRoute.Actions()) }
      CiWorkflowFileHeader(route.path, route.ref, Modifier.weight(1f).padding(start = 8.dp))
    }
    WorkflowFileView(store, route.path, route.ref, Modifier.weight(1f))
  }
}

/**
 * The system's save dialog, then the host writes the zip there itself: it runs on this
 * machine, so nothing travels through the socket and no size cap applies.
 */
internal fun desktopArtifactSaver(host: HostStore): ArtifactSaver = ArtifactSaver { store, artifact ->
  val repoRoot = host.session(store.sessionId)?.repoRoot ?: return@ArtifactSaver ArtifactSave.Failed("This session's repository isn't known yet.")
  val name = artifactFileName(artifact.name)
  val destination = withContext(Dispatchers.Main) {
    val dialog = FileDialog(null as Frame?, "Save $name", FileDialog.SAVE)
    dialog.file = name
    dialog.isVisible = true
    dialog.file?.let { File(dialog.directory, it).path }
  } ?: return@ArtifactSaver ArtifactSave.Cancelled
  val backend = host.backend ?: return@ArtifactSaver ArtifactSave.Failed("Not connected to the computer.")
  try {
    backend.request(Commands.CiDownloadArtifact, CommandsTypes.CiDownloadArtifactParams(repoRoot, artifact.id.toLong(), destination))
    ArtifactSave.Saved("Saved ${File(destination).name}.")
  } catch (e: Exception) {
    if (HostStore.isQuiet(e)) ArtifactSave.Cancelled else ArtifactSave.Failed(HostStore.describe(e))
  }
}
