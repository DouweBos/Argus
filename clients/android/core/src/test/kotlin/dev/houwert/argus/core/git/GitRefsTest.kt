package dev.houwert.argus.core.git

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.bool
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.EnrichedBranch
import dev.houwert.argus.kit.protocol.generated.GitRemoteBranch
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.runTest

class GitRefsTest {
  @Test
  fun cleansTypedBranchNames() {
    assertEquals("fix-the-login", GitRefs.branchName("  fix the login "))
    assertEquals("feature/x", GitRefs.branchName("-feature/x/"))
  }

  @Test
  fun remoteOnlyLeavesOutTrackedAndHead() {
    val refs = GitRefs(
      local = listOf(EnrichedBranch("main", "refs/heads/main", null, 0.0, 0.0, true)),
      remote = listOf(
        GitRemoteBranch("origin/main", "origin", "main"),
        GitRemoteBranch("origin/HEAD", "origin", "HEAD"),
        GitRemoteBranch("origin/x", "origin", "x"),
      ),
      tags = emptyList(),
    )
    assertEquals(listOf("origin/x"), refs.remoteOnly.map { it.name })
    assertEquals("main", refs.current?.name)
  }

  @Test
  fun anUnmergedBranchAsksToForce() = runTest {
    val fake = FakeBackend().apply { fail(Commands.GitDeleteBranch, Exception("error: The branch 'x' is not fully merged.")) }
    val workspace = GitWorkspace("s1") { fake }
    assertEquals(DeleteOutcome.Unmerged, workspace.deleteBranch("x"))
    assertNull(workspace.failure.value)
  }

  @Test
  fun forcedDeleteSendsForce() = runTest {
    val fake = FakeBackend().apply {
      reply(Commands.GitStatus, """{"branch":"main","ahead":0,"behind":0,"dirtyCount":0,"stashCount":0,"conflictCount":0,"detached":false}""")
      for (c in listOf(Commands.GetSessionStatus, Commands.GetSessionDiff, Commands.GetSessionUntrackedDiff, Commands.GetSessionStagedDiff)) reply(c, "\"\"")
    }
    val workspace = GitWorkspace("s1") { fake }
    assertEquals(DeleteOutcome.Deleted, workspace.deleteBranch("x", force = true))
    assertEquals(true, fake.params(Commands.GitDeleteBranch)!!.bool("force"))
  }
}
