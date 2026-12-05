package dev.houwert.argus.core.git

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Commands
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json

class GitWorkspaceTest {
  private val status = """{"branch":"main","ahead":1,"behind":0,"dirtyCount":2,"stashCount":0,"conflictCount":0,"detached":false}"""
  private val diff = "diff --git a/f.txt b/f.txt\n--- a/f.txt\n+++ b/f.txt\n@@ -1,2 +1,2 @@\n-a\n+A\n b\n"

  private fun backend() = FakeBackend().apply {
    reply(Commands.GitStatus, status)
    reply(Commands.GetSessionStatus, Json.encodeToString(" M f.txt\nA  n.txt\n?? u.txt\n"))
    reply(Commands.GetSessionDiff, Json.encodeToString(diff))
    reply(Commands.GetSessionUntrackedDiff, Json.encodeToString(""))
    reply(Commands.GetSessionStagedDiff, Json.encodeToString(""))
    reply(Commands.GitCommit, Json.encodeToString("[main abc] msg"))
  }

  @Test
  fun refreshSplitsTheWorkingCopy() = runTest {
    val workspace = GitWorkspace("s1", backend().let { b -> { b } })
    workspace.refresh()
    assertTrue(workspace.loaded.value)
    assertEquals(listOf("n.txt"), workspace.copy.value.staged.map { it.path })
    assertEquals(listOf("f.txt", "u.txt"), workspace.copy.value.unstaged.map { it.path })
    assertNotNull(workspace.diff("f.txt", staged = false))
    assertEquals("main", workspace.status.value?.branch)
  }

  @Test
  fun stagingLinesSendsTheNarrowedPatch() = runTest {
    val fake = backend()
    val workspace = GitWorkspace("s1") { fake }
    workspace.refresh()
    val file = workspace.diff("f.txt", staged = false)!!
    val hunk = file.hunks.single()
    val added = hunk.lines.first { it.text == "A" }.id
    assertTrue(workspace.stageLines(file, hunk, setOf(added)))
    val patch = fake.params(Commands.StageHunk)!!.string("patch")!!
    assertTrue(patch.endsWith("@@ -1,2 +1,3 @@\n a\n+A\n b\n"), patch)
    assertEquals(1, workspace.generation.value)
  }

  @Test
  fun aFailureIsKeptForTheBanner() = runTest {
    val fake = backend().apply { fail(Commands.StageFile) }
    val workspace = GitWorkspace("s1") { fake }
    assertFalse(workspace.stage("f.txt"))
    assertNotNull(workspace.failure.value)
    workspace.dismissFailure()
    assertNull(workspace.failure.value)
  }

  @Test
  fun commitNeedsAMessageUnlessAmending() = runTest {
    val fake = backend()
    val workspace = GitWorkspace("s1") { fake }
    assertNull(workspace.commit("  "))
    assertEquals("[main abc] msg", workspace.commit("msg"))
    assertEquals("msg", fake.params(Commands.GitCommit)!!.string("message"))
  }

}
