package dev.houwert.argus.ui.transcript

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.produceState
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.readFileBytes
import kotlinx.coroutines.CancellationException

/** A linked image or video in a session's worktree, shown in the image viewer instead of the file screen. */
@Immutable
data class ViewerFile(val sessionId: String, val path: String, val kind: Kind) {
  enum class Kind { Image, Video }

  val name: String get() = path.substringAfterLast('/').ifEmpty { "file" }
  val mediaType: String get() = mediaTypeOf(path) ?: "application/octet-stream"

  companion object {
    private val types = mapOf(
      "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif",
      "webp" to "image/webp", "bmp" to "image/bmp", "heic" to "image/heic", "heif" to "image/heif",
      "tif" to "image/tiff", "tiff" to "image/tiff",
      "mp4" to "video/mp4", "mov" to "video/quicktime", "m4v" to "video/x-m4v",
    )

    fun mediaTypeOf(path: String): String? =
      types[path.substringAfterLast('/').substringAfterLast('.', "").lowercase()]

    /** Null when the path isn't an image or video the viewer shows. */
    fun of(sessionId: String, path: String): ViewerFile? {
      val type = mediaTypeOf(path) ?: return null
      return ViewerFile(sessionId, path, if (type.startsWith("video/")) Kind.Video else Kind.Image)
    }
  }
}

sealed interface ViewerFileLoad {
  data object Loading : ViewerFileLoad
  class Loaded(val bytes: ByteArray) : ViewerFileLoad
  data class Failed(val message: String) : ViewerFileLoad
}

/** The file's bytes over `files.read_bytes`; a refusal shows the host's own sentence. */
@Composable
internal fun rememberViewerFileBytes(host: HostStore, file: ViewerFile): ViewerFileLoad =
  produceState<ViewerFileLoad>(ViewerFileLoad.Loading, file) {
    value = try {
      ViewerFileLoad.Loaded(host.readFileBytes(file.sessionId, file.path))
    } catch (error: CancellationException) {
      throw error
    } catch (error: Throwable) {
      ViewerFileLoad.Failed(error.message?.takeIf { it.isNotBlank() } ?: "Couldn't open ${file.name}")
    }
  }.value
