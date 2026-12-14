package dev.houwert.argus.app.platform

import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import dev.houwert.argus.app.screens.git.ArtifactSave
import dev.houwert.argus.app.screens.git.ArtifactSaver
import dev.houwert.argus.app.screens.git.artifactFileName
import dev.houwert.argus.core.stores.HostStore
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Fetches the artifact's zip from the computer first, so a refusal shows before any picker,
 * then lets the user choose where in Files it goes.
 */
@Composable
fun rememberAndroidArtifactSaver(): ArtifactSaver {
  val context = LocalContext.current
  val pending = remember { AtomicReference<CompletableDeferred<Uri?>?>(null) }
  val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
    pending.getAndSet(null)?.complete(uri)
  }
  return remember(context, launcher) {
    ArtifactSaver { store, artifact ->
      val file = try {
        store.downloadArtifact(artifact.id.toLong())
      } catch (e: Exception) {
        return@ArtifactSaver if (HostStore.isQuiet(e)) ArtifactSave.Cancelled else ArtifactSave.Failed(HostStore.describe(e))
      }
      val picked = CompletableDeferred<Uri?>()
      pending.getAndSet(picked)?.complete(null)
      val name = artifactFileName(file.name)
      launcher.launch(name)
      val uri = picked.await() ?: return@ArtifactSaver ArtifactSave.Cancelled
      val written = withContext(Dispatchers.IO) {
        runCatching {
          val bytes = Base64.decode(file.data, Base64.DEFAULT)
          context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } != null
        }.getOrDefault(false)
      }
      if (written) ArtifactSave.Saved("Saved $name.") else ArtifactSave.Failed("Couldn't write $name there.")
    }
  }
}
