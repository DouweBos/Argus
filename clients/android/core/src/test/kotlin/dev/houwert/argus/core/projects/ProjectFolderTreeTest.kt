package dev.houwert.argus.core.projects

import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Test

class ProjectFolderTreeTest {
  private fun folder(id: String, parent: String? = null) = ProjectFolder(id, id.uppercase(), parentId = parent)
  private fun project(name: String, folder: String? = null) = RemoteProject("/w/$name", name, folderId = folder)

  // a > b > c > d (depth 4), e on its own.
  private val chain = listOf(folder("a"), folder("b", "a"), folder("c", "b"), folder("d", "c"), folder("e"))

  @Test fun theLayoutIsATreeWithSubfoldersBeforeProjects() {
    val layout = ProjectFolderLayout.of(
      listOf(project("p1", "a"), project("p2", "b"), project("p3"), project("p4", "a")),
      listOf(folder("a"), folder("x"), folder("b", "a")),
    )

    assertEquals(listOf("a", "x"), layout.folders.map { it.folder.id })
    val a = layout.folders[0]
    assertEquals(listOf("b"), a.children.map { it.folder.id })
    assertEquals(2, a.children[0].depth)
    assertEquals("a", a.children[0].parentId)
    assertEquals(3, a.projectCount)
    assertEquals(listOf("a", "b", "x"), layout.allFolders.map { it.folder.id })
    assertEquals(
      listOf("folder:a", "folder:b", "project:p2:2", "project:p1:1", "project:p4:1", "folder:x", "project:p3:0"),
      layout.rows(emptySet()).map(::describe),
    )
  }

  @Test fun collapsingAFolderHidesItsWholeSubtree() {
    val layout = ProjectFolderLayout.of(listOf(project("p1", "b"), project("p2")), listOf(folder("a"), folder("b", "a")))
    assertEquals(listOf("folder:a", "project:p2:0"), layout.rows(setOf("a")).map(::describe))
    assertEquals(listOf("folder:a", "folder:b", "project:p2:0"), layout.rows(setOf("b")).map(::describe))
  }

  @Test fun anUnknownParentOrACycleStaysVisibleAtTheTopLevel() {
    val layout = ProjectFolderLayout.of(emptyList(), listOf(folder("a", "gone"), folder("b", "c"), folder("c", "b"), folder("s", "s")))
    assertEquals(listOf("a", "s", "b"), layout.folders.map { it.folder.id })
    assertEquals(listOf("a", "s", "b", "c"), layout.allFolders.map { it.folder.id })
  }

  @Test fun depthAndHeight() {
    assertEquals(1, depthOf(chain, "a"))
    assertEquals(4, depthOf(chain, "d"))
    assertEquals(4, heightOf(chain, "a"))
    assertEquals(1, heightOf(chain, "d"))
    assertEquals(2, depthOf(listOf(folder("x", "y"), folder("y", "x")), "x"))
  }

  @Test fun nestingRefusesCyclesAndTooDeep() {
    assertTrue(canNest(chain, "e", null))
    assertTrue(canNest(chain, "e", "c"))
    assertFalse(canNest(chain, "e", "d"))
    assertFalse(canNest(chain, "a", "a"))
    assertFalse(canNest(chain, "a", "c"))
    assertTrue(canNest(chain, "b", "e"))
    assertFalse(canNest(chain, "a", "e"))
    assertTrue(canNest(chain, "c", "e"))
    assertTrue(canNest(chain, null, "c"))
    assertFalse(canNest(chain, null, "d"))
    assertFalse(canNest(chain, "e", "gone"))
  }

  @Test fun reorderingIntoAParentGoesBeforeASiblingThereOrLast() {
    val folders = listOf(folder("a"), folder("b", "a"), folder("c"), folder("d", "a"))

    assertEquals(
      listOf(folder("a"), folder("c", "a"), folder("b", "a"), folder("d", "a")),
      reorderFolder(folders, "c", "a", "b"),
    )
    // "c" is not a sibling under "a": last there.
    assertEquals(listOf(folder("a"), folder("b", "a"), folder("d", "a"), folder("c", "a")), reorderFolder(folders, "c", "a", "c2"))
    assertEquals(listOf(folder("a"), folder("c"), folder("d", "a"), folder("b")), reorderFolder(folders, "b", null, null))
    assertNull(reorderFolder(folders, "a", "b", null))
    assertNull(reorderFolder(folders, "d", "a", null))
  }

  @Test fun deletingMovesSubfoldersAndProjectsUpInItsPlace() {
    val folders = listOf(folder("a"), folder("x", "a"), folder("b", "a"), folder("c", "b"), folder("d", "b"), folder("y", "a"))

    assertEquals(
      listOf(folder("a"), folder("x", "a"), folder("c", "a"), folder("d", "a"), folder("y", "a")),
      foldersAfterDeleting(folders, "b"),
    )
    assertEquals(listOf(folder("x"), folder("b"), folder("y")), foldersAfterDeleting(listOf(folder("a"), folder("x", "a"), folder("b", "a"), folder("y", "a")), "a"))
    val projects = projectsAfterDeleting(listOf(project("p", "b"), project("q", "c")), "b", "a")
    assertEquals(listOf("a", "c"), projects.map { it.folderId })
  }

  @Test fun shiftingAFolderStaysAmongItsSiblings() {
    val layout = ProjectFolderLayout.of(emptyList(), listOf(folder("a"), folder("b", "a"), folder("c", "a"), folder("e")))
    assertNull(layout.shiftFolder("b", up = true))
    assertEquals(FolderPlacement("a", null), layout.shiftFolder("b", up = false))
    assertEquals(FolderPlacement("a", "b"), layout.shiftFolder("c", up = true))
    assertNull(layout.shiftFolder("c", up = false))
    assertEquals(FolderPlacement(null, "a"), layout.shiftFolder("e", up = true))
  }

  @Test fun moveTargetsSkipItselfItsSubtreeItsParentAndTooDeep() {
    val layout = ProjectFolderLayout.of(emptyList(), chain)
    assertEquals(listOf("a", "b", "c"), layout.moveTargets("e").map { it.folder.id })
    assertEquals(listOf("e"), layout.moveTargets("b").map { it.folder.id })
    assertEquals(listOf("a", "b", "e"), layout.moveTargets("d").map { it.folder.id })
    assertTrue(layout.canCreateInside("c"))
    assertFalse(layout.canCreateInside("d"))
  }

  @Test fun theDeleteMessageSaysWhereTheContentsGo() {
    assertEquals("The folder is empty.", ProjectFolderLayout.deleteMessage(0))
    assertEquals("Its project moves back to the top level. No project is removed.", ProjectFolderLayout.deleteMessage(1))
    assertEquals(
      "Its 2 projects and subfolder move up into the folder around it. No project is removed.",
      ProjectFolderLayout.deleteMessage(2, 1, nested = true),
    )
  }

  private fun describe(row: ProjectFolderRow) = when (row) {
    is ProjectFolderRow.Folder -> "folder:${row.section.folder.id}"
    is ProjectFolderRow.Project -> "project:${row.project.name}:${row.depth}"
  }
}
