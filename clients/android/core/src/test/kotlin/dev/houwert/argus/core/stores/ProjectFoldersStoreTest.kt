package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlinx.serialization.json.JsonNull
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Test

class ProjectFoldersStoreTest {
  private val list = """{"projects":[{"repo_root":"/a","name":"a","folder_id":"f1"},{"repo_root":"/b","name":"b"}],"folders":[{"id":"f1","name":"Work"}]}"""

  private suspend fun TestScope.attached(): Pair<HostStore, FakeBackend> {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.ProjectsList, list)
    attach(store, backend)
    store.refreshProjects()
    return store to backend
  }

  @Test fun theProjectListBringsItsFolders() = runTest {
    val (store, _) = attached()
    assertEquals(listOf("Work"), store.projectFolders.value.map { it.name })
    assertTrue(store.supportsProjectFolders.value)
    assertEquals("f1", store.projects.value.first { it.repoRoot == "/a" }.folderId)
  }

  @Test fun anOlderHostHasNoFolders() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsList, """{"projects":[{"repo_root":"/a","name":"a"}]}""")
    store.refreshProjects()
    assertEquals(emptyList(), store.projectFolders.value)
    assertFalse(store.supportsProjectFolders.value)
  }

  @Test fun newFolderCanTakeAProjectStraightIn() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsCreateFolder, """{"folder":{"id":"f2","name":"Play"}}""")
    backend.reply(Methods.ProjectsMoveToFolder, """{"accepted":true}""")

    val folder = store.createProjectFolder("  Play ", moving = "/b")

    assertEquals("f2", folder?.id)
    assertEquals("Play", backend.params(Methods.ProjectsCreateFolder)?.string("name"))
    val move = assertNotNull(backend.params(Methods.ProjectsMoveToFolder))
    assertEquals("/b", move.string("repo_root"))
    assertEquals("f2", move.string("folder_id"))
  }

  @Test fun removingFromAFolderSendsAnExplicitNull() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsMoveToFolder, """{"accepted":true}""")

    store.moveProjectToFolder("/a", null)

    assertEquals(JsonNull, backend.params(Methods.ProjectsMoveToFolder)?.get("folder_id"))
  }

  @Test fun renameAndDeleteNameTheFolder() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsRenameFolder, """{"accepted":true}""")
    backend.reply(Methods.ProjectsDeleteFolder, """{"accepted":true}""")

    store.renameProjectFolder("f1", "Clients ")
    store.deleteProjectFolder("f1")

    assertEquals("Clients", backend.params(Methods.ProjectsRenameFolder)?.string("name"))
    assertEquals("f1", backend.params(Methods.ProjectsDeleteFolder)?.string("folder_id"))
  }

  @Test fun aRefusedCreateMakesNoFolder() = runTest {
    val (store, backend) = attached()
    backend.fail(Methods.ProjectsCreateFolder)

    assertNull(store.createProjectFolder("Play"))
    assertEquals(listOf("f1"), store.projectFolders.value.map { it.id })
  }
}
