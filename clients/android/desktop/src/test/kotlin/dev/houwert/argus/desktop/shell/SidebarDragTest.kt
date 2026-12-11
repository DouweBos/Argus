package dev.houwert.argus.desktop.shell

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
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

  private fun folderDrag() = drag().apply {
    register("folder-slot:work", SidebarFolderDropTarget("work"), Rect(0f, 0f, 200f, 30f))
    register("folder-slot:play", SidebarFolderDropTarget("play"), Rect(0f, 40f, 200f, 70f))
    register("folders-end", SidebarFolderDropTarget(null), Rect(0f, 70f, 200f, 100f))
  }

  @Test fun droppingAFolderOnAnotherGoesJustBeforeIt() {
    val drag = folderDrag()
    val folder = ProjectFolder("play", "Play")
    drag.start(folder, Offset(10f, 50f))
    drag.move(Offset(0f, -40f))

    assertNull(drag.hovered)
    assertEquals(SidebarFolderDropTarget("work"), drag.hoveredFolder)
    assertEquals(folder to SidebarFolderDropTarget("work"), drag.dropFolder())
    assertNull(drag.folder)
  }

  @Test fun droppingAFolderOnItsOwnHeaderDoesNothing() {
    val drag = folderDrag()
    drag.start(ProjectFolder("play", "Play"), Offset(10f, 50f))
    assertNull(drag.hoveredFolder)
    assertNull(drag.dropFolder())
  }

  @Test fun theEndSlotPutsAFolderLast() {
    val drag = folderDrag()
    drag.start(ProjectFolder("work", "Work"), Offset(10f, 10f))
    drag.move(Offset(0f, 75f))
    assertEquals(SidebarFolderDropTarget(null), drag.dropFolder()?.second)
  }

  @Test fun aFolderNeverLandsAmongProjects() {
    val drag = folderDrag()
    drag.start(ProjectFolder("work", "Work"), Offset(10f, 10f))
    drag.move(Offset(0f, 105f))
    assertNull(drag.hoveredFolder)
    assertNull(drag.dropFolder())
  }

  @Test fun aProjectDragIgnoresFolderSlots() {
    val drag = folderDrag()
    drag.start(RemoteProject("/a", "a"), Offset(10f, 80f))
    assertNull(drag.hoveredFolder)
    assertNull(drag.hovered)
  }
}
