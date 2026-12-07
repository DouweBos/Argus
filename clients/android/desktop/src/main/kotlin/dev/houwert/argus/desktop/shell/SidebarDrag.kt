package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import dev.houwert.argus.kit.protocol.generated.RemoteProject

/** Where a dragged project lands: a folder by id, or the top level when null. */
data class SidebarDropTarget(val folderId: String?)

/**
 * A project header being dragged across the sidebar. Rows register their bounds as drop targets,
 * and the pointer is hit-tested against them, so it works across the lazy list without a drag API.
 */
class SidebarDrag {
  var project by mutableStateOf<RemoteProject?>(null)
    private set
  private var pointer by mutableStateOf(Offset.Zero)
  private val targets = mutableMapOf<String, Pair<SidebarDropTarget, Rect>>()

  /** The target under the pointer, if dropping there would move the project. */
  val hovered: SidebarDropTarget?
    get() {
      val dragged = project ?: return null
      val at = pointer
      return targets.values.firstOrNull { (_, rect) -> rect.contains(at) }?.first?.takeIf { it.folderId != dragged.folderId }
    }

  fun start(project: RemoteProject, at: Offset) {
    this.project = project
    pointer = at
  }

  fun move(by: Offset) { pointer += by }

  /** Ends the drag, answering the project and where it should go, or null when it lands nowhere new. */
  fun drop(): Pair<RemoteProject, SidebarDropTarget>? {
    val result = project?.let { dragged -> hovered?.let { dragged to it } }
    project = null
    return result
  }

  fun cancel() { project = null }

  internal fun register(id: String, target: SidebarDropTarget, bounds: Rect) { targets[id] = target to bounds }
  internal fun unregister(id: String) { targets.remove(id) }
}

/** Makes the row a place [drag] can drop on; [id] is unique per row, several rows may share a [target]. */
@Composable
fun Modifier.sidebarDropTarget(drag: SidebarDrag, id: String, target: SidebarDropTarget): Modifier {
  DisposableEffect(id) { onDispose { drag.unregister(id) } }
  return onGloballyPositioned { drag.register(id, target, it.boundsInRoot()) }
}

/** Lets the project's header be dragged; [onDrop] gets where it landed. */
@Composable
fun Modifier.sidebarDragSource(drag: SidebarDrag, project: RemoteProject, onDrop: (RemoteProject, SidebarDropTarget) -> Unit): Modifier {
  val current by rememberUpdatedState(project)
  val drop by rememberUpdatedState(onDrop)
  val origin = remember { arrayOf(Offset.Zero) }
  return onGloballyPositioned { origin[0] = it.positionInRoot() }.pointerInput(project.repoRoot) {
    detectDragGestures(
      onDragStart = { drag.start(current, origin[0] + it) },
      onDrag = { change, amount -> change.consume(); drag.move(amount) },
      onDragEnd = { drag.drop()?.let { (dragged, target) -> drop(dragged, target) } },
      onDragCancel = { drag.cancel() },
    )
  }
}
