package dev.houwert.argus.desktop.shell

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class SidebarDragTest {
  private val work = SidebarDropTarget("work")
  private val top = SidebarDropTarget(null)

  private fun drag() = SidebarDrag().apply {
    register("folder:work", work, Rect(0f, 0f, 200f, 30f))
    register("top-level", top, Rect(0f, 100f, 200f, 130f))
  }

  @Test fun droppingOnAFolderMovesTheProjectIn() {
    val drag = drag()
    val project = RemoteProject("/a", "a")
    drag.start(project, Offset(10f, 200f))
    drag.move(Offset(0f, -190f))

    assertEquals(work, drag.hovered)
    assertEquals(project to work, drag.drop())
    assertNull(drag.project)
  }

  @Test fun droppingOnItsOwnHeaderDoesNothing() {
    val drag = drag()
    drag.register("project:/a", SidebarDropTarget("work", beforeRepoRoot = "/a"), Rect(0f, 40f, 200f, 70f))
    drag.start(RemoteProject("/a", "a", folderId = "work"), Offset(10f, 50f))
    assertNull(drag.hovered)
    assertNull(drag.drop())
  }

  @Test fun droppingOnAnotherProjectGoesJustBeforeItInItsFolder() {
    val drag = drag()
    val before = SidebarDropTarget("work", beforeRepoRoot = "/b")
    drag.register("project:/b", before, Rect(0f, 40f, 200f, 70f))
    drag.start(RemoteProject("/a", "a"), Offset(10f, 200f))
    drag.move(Offset(0f, -150f))
    assertEquals(before, drag.drop()?.second)
  }

  @Test fun itsOwnFolderHeaderPutsItLastThere() {
    val drag = drag()
    drag.start(RemoteProject("/a", "a", folderId = "work"), Offset(10f, 10f))
    assertEquals(work, drag.drop()?.second)
  }

  @Test fun theTopLevelTakesAProjectOutOfItsFolder() {
    val drag = drag()
    drag.start(RemoteProject("/a", "a", folderId = "work"), Offset(10f, 10f))
    drag.move(Offset(0f, 105f))
    assertEquals(top, drag.drop()?.second)
  }

  @Test fun aRowScrolledAwayIsNoLongerATarget() {
    val drag = drag()
    drag.unregister("folder:work")
    drag.start(RemoteProject("/a", "a"), Offset(10f, 10f))
    assertNull(drag.drop())
  }

  // work, play, then a > b > c > d (four deep).
  private val layout = ProjectFolderLayout.of(
    emptyList(),
    listOf(
      ProjectFolder("work", "Work"), ProjectFolder("play", "Play"), ProjectFolder("a", "A"),
      ProjectFolder("b", "B", parentId = "a"), ProjectFolder("c", "C", parentId = "b"), ProjectFolder("d", "D", parentId = "c"),
    ),
  )
  private val headers = mapOf("work" to 0f, "play" to 50f, "b" to 150f, "d" to 200f, "a" to 300f)

  private fun folderDrag() = drag().apply {
    folderTree = layout.tree
    for ((id, top) in headers) {
      val slots = folderSlots(layout.section(id)!!, layout, collapsed = false)
      val ids = listOf("top", "middle", "bottom").map { "folder-slot:$id:$it" }
      registerFolderHeader(ids, Rect(0f, top, 200f, top + 40f), slots.before, slots.inside, slots.after)
    }
    register("folders-end", SidebarFolderDropTarget(null, null), Rect(0f, 100f, 200f, 120f))
  }

  private fun SidebarDrag.dragFolder(id: String, toY: Float): SidebarFolderDropTarget? {
    start(layout.section(id)!!.folder, Offset(10f, headers.getValue(id) + 20f))
    move(Offset(0f, toY - headers.getValue(id) - 20f))
    return hoveredFolder
  }

  @Test fun theTopEdgeOfAHeaderPutsTheFolderJustBeforeIt() {
    val drag = folderDrag()
    assertEquals(SidebarFolderDropTarget(null, "work", "work", FolderDropPosition.Before), drag.dragFolder("play", 5f))
    assertNull(drag.hovered)
    assertEquals(layout.section("play")!!.folder, drag.dropFolder()?.first)
    assertNull(drag.folder)
  }

  @Test fun theMiddleOfAHeaderPutsTheFolderInside() {
    val drag = folderDrag()
    assertEquals(SidebarFolderDropTarget("work", null, "work", FolderDropPosition.Inside), drag.dragFolder("play", 20f))
  }

  @Test fun theBottomEdgeGoesAfterItOrFirstInsideWhenItShowsSubfolders() {
    val drag = folderDrag()
    assertEquals(SidebarFolderDropTarget(null, "a", "play", FolderDropPosition.After), drag.dragFolder("work", 85f))
    drag.cancel()
    assertEquals(SidebarFolderDropTarget("b", "c", "b", FolderDropPosition.After), drag.dragFolder("work", 185f))
  }

  @Test fun droppingAFolderOnItsOwnHeaderDoesNothing() {
    val drag = folderDrag()
    assertNull(drag.dragFolder("play", 70f))
    assertNull(drag.dropFolder())
  }

  @Test fun aFolderNeverGoesInsideItsOwnSubtreeOrTooDeep() {
    val drag = folderDrag()
    assertNull(drag.dragFolder("a", 220f))
    drag.cancel()
    // a is four levels tall: inside work would make five.
    assertNull(drag.dragFolder("a", 20f))
    drag.cancel()
    // d is already four deep: nothing fits inside it.
    assertNull(drag.dragFolder("work", 220f))
    drag.cancel()
    assertEquals(SidebarFolderDropTarget("c", "d", "d", FolderDropPosition.Before), drag.dragFolder("work", 202f))
  }

  @Test fun theEndSlotPutsAFolderLast() {
    val drag = folderDrag()
    assertEquals(SidebarFolderDropTarget(null, null), drag.dragFolder("work", 110f))
  }

  @Test fun aFolderNeverLandsAmongProjects() {
    val drag = folderDrag()
    assertNull(drag.dragFolder("work", 130f))
    assertNull(drag.dropFolder())
  }

  @Test fun aProjectDragIgnoresFolderSlots() {
    val drag = folderDrag()
    drag.start(RemoteProject("/a", "a"), Offset(10f, 160f))
    assertNull(drag.hoveredFolder)
    assertNull(drag.hovered)
  }
}
