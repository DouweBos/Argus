package dev.houwert.argus.ui.transcript

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * One full-screen image presenter per transcript. Holds image ids, not decoded images: a message
 * can carry several and only the tapped one is surely loaded, so the pager resolves the rest as you reach them.
 * Or, in file mode, one linked image or video from the session's worktree.
 */
@Stable
class ImageViewerState {
  var agentKey by mutableStateOf("")
    private set
  var imageIds by mutableStateOf(emptyList<String>())
    private set
  var current by mutableStateOf<String?>(null)
  var file by mutableStateOf<ViewerFile?>(null)
    private set

  val isPresented: Boolean get() = current != null || file != null

  fun present(agentKey: String, imageIds: List<String>, at: Int) {
    if (at !in imageIds.indices) return
    file = null
    this.agentKey = agentKey
    this.imageIds = imageIds
    current = imageIds[at]
  }

  /** False when [path] isn't an image or video, so the caller opens it its usual way. */
  fun presentFile(sessionId: String, path: String): Boolean {
    val linked = ViewerFile.of(sessionId, path) ?: return false
    current = null
    imageIds = emptyList()
    file = linked
    return true
  }

  fun dismiss() {
    current = null
    imageIds = emptyList()
    file = null
  }

  val currentIndex: Int? get() = current?.let { imageIds.indexOf(it).takeIf { i -> i >= 0 } }

  /** "2 of 3", or null for a lone image. */
  val positionLabel: String?
    get() {
      val index = currentIndex ?: return null
      return if (imageIds.size > 1) "${index + 1} of ${imageIds.size}" else null
    }

  /** Step to the next image, wrapping; false when there is nowhere to go. */
  fun next(): Boolean = page(1)

  fun previous(): Boolean = page(-1)

  private fun page(step: Int): Boolean {
    val index = currentIndex ?: return false
    if (imageIds.size < 2) return false
    current = imageIds[(index + step + imageIds.size) % imageIds.size]
    return true
  }
}
