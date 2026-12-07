package dev.houwert.argus.core.projects

import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.Test

class ProjectFoldersTest {
  private fun project(name: String, folder: String? = null) = RemoteProject("/w/$name", name, folderId = folder)

  @Test fun foldersComeFirstInTheirOrderWithTheirProjectsThenTheRest() {
    val projects = listOf(project("a"), project("b", "f2"), project("c", "f1"), project("d"), project("e", "f2"))
    val folders = listOf(ProjectFolder("f2", "Work"), ProjectFolder("f1", "Play"))

    val layout = ProjectFolderLayout.of(projects, folders)

    assertEquals(listOf("f2", "f1"), layout.folders.map { it.folder.id })
    assertEquals(listOf("b", "e"), layout.folders[0].projects.map { it.name })
    assertEquals(listOf("c"), layout.folders[1].projects.map { it.name })
    assertEquals(listOf("a", "d"), layout.topLevel.map { it.name })
  }

  @Test fun anEmptyFolderStillShows() {
    val layout = ProjectFolderLayout.of(listOf(project("a")), listOf(ProjectFolder("f", "Empty")))
    assertEquals(emptyList(), layout.folders.single().projects)
    assertFalse(layout.isEmpty)
  }

  @Test fun aProjectInAnUnknownFolderStaysAtTheTopLevel() {
    val layout = ProjectFolderLayout.of(listOf(project("a", "gone")), emptyList())
    assertEquals(listOf("a"), layout.topLevel.map { it.name })
  }

  @Test fun anOlderHostWithoutFoldersListsEverythingAtTheTopLevel() {
    val layout = ProjectFolderLayout.of(listOf(project("a"), project("b")), emptyList())
    assertTrue(layout.folders.isEmpty())
    assertEquals(listOf("a", "b"), layout.topLevel.map { it.name })
  }

  @Test fun collapsedFoldersOutliveTheApp() {
    val preferences = Preferences(InMemoryKeyValueStore())
    val folds = CollapsedProjectFolders(preferences)

    assertTrue(folds.toggle("f1"))
    assertEquals(setOf("f1"), CollapsedProjectFolders(preferences).ids.value)
    assertFalse(folds.toggle("f1"))
    assertEquals(emptySet(), CollapsedProjectFolders(preferences).ids.value)
  }
}
