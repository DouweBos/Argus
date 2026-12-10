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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.theme.ArgusTheme

/**
 * Where a dragged project lands: a folder by id (the top level when null), just before [beforeRepoRoot] there,
 * or last when that is null. [end] marks the slot after the last top-level project, drawn as a line not a box.
 */
data class SidebarDropTarget(val folderId: String?, val beforeRepoRoot: String? = null, val end: Boolean = false)

/**
 * A project header being dragged across the sidebar. Rows register their bounds as drop targets,
 * and the pointer is hit-tested against them, so it works across the lazy list without a drag API.
 */
class SidebarDrag {
  var project by mutableStateOf<RemoteProject?>(null)
    private set
  private var pointer by mutableStateOf(Offset.Zero)
  private val targets = mutableMapOf<String, Pair<SidebarDropTarget, Rect>>()

  /** The target under the pointer, unless it is the dragged project's own header. */
  val hovered: SidebarDropTarget?
    get() {
      val dragged = project ?: return null
      val at = pointer
      return targets.values.firstOrNull { (_, rect) -> rect.contains(at) }?.first?.takeIf { it.beforeRepoRoot != dragged.repoRoot }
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

/** The accent line that shows where a dragged project would be inserted: [gap] above the row, in the space between rows. */
@Composable
fun Modifier.dropInsertionLine(on: Boolean, gap: Dp): Modifier {
  if (!on) return this
  val accent = ArgusTheme.colors.accent
  return drawBehind {
    val thickness = 2.dp.toPx()
    drawRoundRect(accent, Offset(0f, -gap.toPx() / 2 - thickness / 2), Size(size.width, thickness), CornerRadius(thickness / 2))
  }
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
