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
import dev.houwert.argus.core.projects.canNest
import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.ui.theme.ArgusTheme

/**
 * Where a dragged project lands: a folder by id (the top level when null), just before [beforeRepoRoot] there,
 * or last when that is null. [end] marks the slot after the last top-level project, drawn as a line not a box.
 */
data class SidebarDropTarget(val folderId: String?, val beforeRepoRoot: String? = null, val end: Boolean = false)

/** Where on a folder header a dragged folder would land: above it, inside it, or below it. */
enum class FolderDropPosition { Before, Inside, After }

/**
 * Where a dragged folder lands: inside [parentId] (null: the top level), just before [beforeFolderId] or last there;
 * never among projects. [anchor] is the header that shows it, at [position]; null for the end slot.
 */
data class SidebarFolderDropTarget(
  val parentId: String?,
  val beforeFolderId: String?,
  val anchor: String? = null,
  val position: FolderDropPosition = FolderDropPosition.Before,
)

/**
 * A project or folder header being dragged across the sidebar. Rows register their bounds as drop targets,
 * and the pointer is hit-tested against them, so it works across the lazy list without a drag API.
 */
class SidebarDrag {
  var project by mutableStateOf<RemoteProject?>(null)
    private set
  var folder by mutableStateOf<ProjectFolder?>(null)
    private set
  private var pointer by mutableStateOf(Offset.Zero)
  private val targets = mutableMapOf<String, Pair<SidebarDropTarget, Rect>>()
  private val folderTargets = mutableMapOf<String, Pair<SidebarFolderDropTarget, Rect>>()

  /** The folders as drawn, to refuse a drop the host would: a cycle, or nesting too deep. */
  var folderTree: List<ProjectFolder> = emptyList()

  /** The target under the pointer, unless it is the dragged project's own header. */
  val hovered: SidebarDropTarget?
    get() {
      val dragged = project ?: return null
      val at = pointer
      return targets.values.firstOrNull { (_, rect) -> rect.contains(at) }?.first?.takeIf { it.beforeRepoRoot != dragged.repoRoot }
    }

  /** The folder slot under the pointer, unless it is on the dragged folder's own header or the host would refuse it. */
  val hoveredFolder: SidebarFolderDropTarget?
    get() {
      val dragged = folder ?: return null
      val at = pointer
      return folderTargets.values.firstOrNull { (_, rect) -> rect.contains(at) }?.first
        ?.takeIf { it.anchor != dragged.id && it.beforeFolderId != dragged.id && canNest(folderTree, dragged.id, it.parentId) }
    }

  fun start(project: RemoteProject, at: Offset) {
    this.project = project
    pointer = at
  }

  fun start(folder: ProjectFolder, at: Offset) {
    this.folder = folder
    pointer = at
  }

  fun move(by: Offset) { pointer += by }

  /** Ends the drag, answering the project and where it should go, or null when it lands nowhere new. */
  fun drop(): Pair<RemoteProject, SidebarDropTarget>? {
    val result = project?.let { dragged -> hovered?.let { dragged to it } }
    project = null
    return result
  }

  /** Ends a folder drag, answering the folder and where it should go, or null when it lands nowhere. */
  fun dropFolder(): Pair<ProjectFolder, SidebarFolderDropTarget>? {
    val result = folder?.let { dragged -> hoveredFolder?.let { dragged to it } }
    folder = null
    return result
  }

  fun cancel() {
    project = null
    folder = null
  }

  internal fun register(id: String, target: SidebarDropTarget, bounds: Rect) { targets[id] = target to bounds }
  internal fun register(id: String, target: SidebarFolderDropTarget, bounds: Rect) { folderTargets[id] = target to bounds }
  internal fun registerFolderHeader(
    ids: List<String>,
    bounds: Rect,
    before: SidebarFolderDropTarget,
    inside: SidebarFolderDropTarget,
    after: SidebarFolderDropTarget,
  ) {
    val edge = bounds.height / 4
    register(ids[0], before, Rect(bounds.left, bounds.top, bounds.right, bounds.top + edge))
    register(ids[1], inside, Rect(bounds.left, bounds.top + edge, bounds.right, bounds.bottom - edge))
    register(ids[2], after, Rect(bounds.left, bounds.bottom - edge, bounds.right, bounds.bottom))
  }

  internal fun unregister(id: String) {
    targets.remove(id)
    folderTargets.remove(id)
  }
}

/** Makes the row a place [drag] can drop on; [id] is unique per row, several rows may share a [target]. */
@Composable
fun Modifier.sidebarDropTarget(drag: SidebarDrag, id: String, target: SidebarDropTarget): Modifier {
  DisposableEffect(id) { onDispose { drag.unregister(id) } }
  return onGloballyPositioned { drag.register(id, target, it.boundsInRoot()) }
}

/** Makes the row a slot a dragged folder can drop into; [id] is unique per row. */
@Composable
fun Modifier.sidebarFolderDropTarget(drag: SidebarDrag, id: String, target: SidebarFolderDropTarget): Modifier {
  DisposableEffect(id) { onDispose { drag.unregister(id) } }
  return onGloballyPositioned { drag.register(id, target, it.boundsInRoot()) }
}

/** A folder header's three slots: the top quarter drops above it, the bottom quarter below, the middle inside. */
@Composable
fun Modifier.sidebarFolderHeaderTargets(
  drag: SidebarDrag,
  folderId: String,
  before: SidebarFolderDropTarget,
  inside: SidebarFolderDropTarget,
  after: SidebarFolderDropTarget,
): Modifier {
  val ids = listOf("top", "middle", "bottom").map { "folder-slot:$folderId:$it" }
  DisposableEffect(folderId) { onDispose { ids.forEach(drag::unregister) } }
  return onGloballyPositioned {
    val bounds = it.boundsInRoot()
    drag.registerFolderHeader(ids, bounds, before, inside, after)
  }
}

/**
 * The accent line that shows where a dragged row would be inserted: [gap] above the row (or below it when [below]),
 * in the space between rows.
 */
@Composable
fun Modifier.dropInsertionLine(on: Boolean, gap: Dp, below: Boolean = false): Modifier {
  if (!on) return this
  val accent = ArgusTheme.colors.accent
  return drawBehind {
    val thickness = 2.dp.toPx()
    val y = if (below) size.height + gap.toPx() / 2 - thickness / 2 else -gap.toPx() / 2 - thickness / 2
    drawRoundRect(accent, Offset(0f, y), Size(size.width, thickness), CornerRadius(thickness / 2))
  }
}

/** Lets the project's header be dragged; [onDrop] gets where it landed. */
@Composable
fun Modifier.sidebarDragSource(drag: SidebarDrag, project: RemoteProject, onDrop: (RemoteProject, SidebarDropTarget) -> Unit): Modifier {
  val current by rememberUpdatedState(project)
  val drop by rememberUpdatedState(onDrop)
  return dragGestures(drag, project.repoRoot, { drag.start(current, it) }) { drag.drop()?.let { (dragged, target) -> drop(dragged, target) } }
}

/** Lets the folder's header be dragged among the folders; [onDrop] gets where it landed. */
@Composable
fun Modifier.sidebarFolderDragSource(drag: SidebarDrag, folder: ProjectFolder, onDrop: (ProjectFolder, SidebarFolderDropTarget) -> Unit): Modifier {
  val current by rememberUpdatedState(folder)
  val drop by rememberUpdatedState(onDrop)
  return dragGestures(drag, "folder:${folder.id}", { drag.start(current, it) }) { drag.dropFolder()?.let { (dragged, target) -> drop(dragged, target) } }
}

@Composable
private fun Modifier.dragGestures(drag: SidebarDrag, key: String, start: (Offset) -> Unit, end: () -> Unit): Modifier {
  val origin = remember { arrayOf(Offset.Zero) }
  return onGloballyPositioned { origin[0] = it.positionInRoot() }.pointerInput(key) {
    detectDragGestures(
      onDragStart = { start(origin[0] + it) },
      onDrag = { change, amount -> change.consume(); drag.move(amount) },
      onDragEnd = { end() },
      onDragCancel = { drag.cancel() },
    )
  }
}
