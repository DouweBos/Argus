package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.core.projects.ProjectColorOverrides
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.ProjectColor
import dev.houwert.argus.kit.protocol.generated.ProjectFolderIcon
import kotlinx.serialization.json.JsonNull
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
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

  @Test fun looksShowOnlyForAHostThatTakesThem() = runTest {
    // Folders, but from before looks: the colour and icon items would fail.
    val (store, backend) = attached()
    assertTrue(store.supportsProjectFolders.value)
    assertFalse(store.supportsProjectLooks.value)

    backend.reply(Methods.ProjectsList, list.dropLast(1) + ""","project_looks":true}""")
    store.refreshProjects()
    assertTrue(store.supportsProjectLooks.value)

    store.reset()
    assertFalse(store.supportsProjectLooks.value)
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

  @Test fun aFolderLooksAsTheHostKeepsIt() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsList, """{"projects":[],"folders":[{"id":"f1","name":"Work","color":"teal","icon":"flask"}]}""")
    store.refreshProjects()
    val folder = store.projectFolders.value.single()
    assertEquals(ProjectColor.teal, folder.color)
    assertEquals(ProjectFolderIcon.flask, folder.icon)
  }

  @Test fun settingAFolderLookSendsBothAndClearsWithNull() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsSetFolderAppearance, """{"accepted":true}""")

    store.setProjectFolderAppearance("f1", ProjectColor.amber, null)

    val sent = assertNotNull(backend.params(Methods.ProjectsSetFolderAppearance))
    assertEquals("f1", sent.string("folder_id"))
    assertEquals("amber", sent.string("color"))
    assertEquals(JsonNull, sent["icon"])
  }

  @Test fun aPickedProjectColorReachesEveryBadge() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsSetColor, """{"accepted":true}""")
    backend.reply(Methods.ProjectsList, """{"projects":[{"repo_root":"/a","name":"a","color":"violet"}],"folders":[]}""")

    store.setProjectColor("/a", ProjectColor.violet)
    runCurrent()

    assertEquals("violet", backend.params(Methods.ProjectsSetColor)?.string("color"))
    assertEquals(ProjectColor.violet, ProjectColorOverrides.colors.value["/a"])

    backend.reply(Methods.ProjectsList, """{"projects":[{"repo_root":"/a","name":"a"}],"folders":[]}""")
    store.setProjectColor("/a", null)
    runCurrent()

    assertEquals(JsonNull, backend.params(Methods.ProjectsSetColor)?.get("color"))
    assertNull(ProjectColorOverrides.colors.value["/a"])
  }

  @Test fun reorderingMovesTheProjectBeforeItsNeighbourAtOnce() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsReorder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.reorderProject("/b", "f1", "/a")

    assertEquals(listOf("/b", "/a"), store.projects.value.map { it.repoRoot })
    assertEquals("f1", store.projects.value.first().folderId)
    val sent = assertNotNull(backend.params(Methods.ProjectsReorder))
    assertEquals("/b", sent.string("repo_root"))
    assertEquals("f1", sent.string("folder_id"))
    assertEquals("/a", sent.string("before_repo_root"))
  }

  @Test fun reorderingWithNoNeighbourGoesLastAndSendsNulls() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsReorder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.reorderProject("/a", null, null)

    assertEquals(listOf("/b", "/a"), store.projects.value.map { it.repoRoot })
    assertNull(store.projects.value.last().folderId)
    val sent = assertNotNull(backend.params(Methods.ProjectsReorder))
    assertEquals(JsonNull, sent["folder_id"])
    assertEquals(JsonNull, sent["before_repo_root"])
  }

  @Test fun reorderingAFolderMovesItAtOnceAndAsksTheHost() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsList, """{"projects":[],"folders":[{"id":"f1","name":"Work"},{"id":"f2","name":"Play"}]}""")
    store.refreshProjects()
    backend.reply(Methods.ProjectsReorderFolder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.reorderProjectFolder("f2", null, "f1")

    assertEquals(listOf("f2", "f1"), store.projectFolders.value.map { it.id })
    val sent = assertNotNull(backend.params(Methods.ProjectsReorderFolder))
    assertEquals("f2", sent.string("folder_id"))
    assertEquals("f1", sent.string("before_folder_id"))
  }

  @Test fun reorderingAFolderLastSendsNullAndANoOpSendsNothing() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsList, """{"projects":[],"folders":[{"id":"f1","name":"Work"},{"id":"f2","name":"Play"}]}""")
    store.refreshProjects()
    backend.reply(Methods.ProjectsReorderFolder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.reorderProjectFolder("f2", null, null)
    assertEquals(0, backend.count(Methods.ProjectsReorderFolder))

    store.reorderProjectFolder("f1", null, null)
    assertEquals(listOf("f2", "f1"), store.projectFolders.value.map { it.id })
    assertEquals(JsonNull, backend.params(Methods.ProjectsReorderFolder)?.get("before_folder_id"))
  }

  @Test fun aFolderCanBeMadeInsideAnother() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsCreateFolder, """{"folder":{"id":"f2","name":"Play","parent_id":"f1"}}""")
    backend.fail(Methods.ProjectsList)

    val folder = store.createProjectFolder("Play", parentId = "f1")

    assertEquals("f1", folder?.parentId)
    assertEquals("f1", backend.params(Methods.ProjectsCreateFolder)?.string("parent_id"))
    assertEquals("f1", store.projectFolders.value.last().parentId)
  }

  @Test fun movingAFolderInsideAnotherSendsTheParent() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProjectsList, """{"projects":[],"folders":[{"id":"f1","name":"Work"},{"id":"f2","name":"Play"}]}""")
    store.refreshProjects()
    backend.reply(Methods.ProjectsReorderFolder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.reorderProjectFolder("f2", "f1", null)

    assertEquals("f1", store.projectFolders.value.first { it.id == "f2" }.parentId)
    val sent = assertNotNull(backend.params(Methods.ProjectsReorderFolder))
    assertEquals("f1", sent.string("parent_id"))
    assertEquals(JsonNull, sent["before_folder_id"])

    // Into its own subfolder: a cycle the host would refuse, so nothing is sent.
    store.reorderProjectFolder("f1", "f2", null)
    assertEquals(1, backend.count(Methods.ProjectsReorderFolder))
  }

  @Test fun deletingANestedFolderMovesItsContentsUp() = runTest {
    val (store, backend) = attached()
    backend.reply(
      Methods.ProjectsList,
      """{"projects":[{"repo_root":"/a","name":"a","folder_id":"f2"}],"folders":[{"id":"f1","name":"Work"},{"id":"f2","name":"Play","parent_id":"f1"},{"id":"f3","name":"Deep","parent_id":"f2"}]}""",
    )
    store.refreshProjects()
    backend.reply(Methods.ProjectsDeleteFolder, """{"accepted":true}""")
    backend.fail(Methods.ProjectsList)

    store.deleteProjectFolder("f2")

    assertEquals(listOf("f1", "f3"), store.projectFolders.value.map { it.id })
    assertEquals("f1", store.projectFolders.value.last().parentId)
    assertEquals("f1", store.projects.value.single().folderId)
  }
}
