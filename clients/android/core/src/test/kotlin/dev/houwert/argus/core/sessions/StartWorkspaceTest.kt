package dev.houwert.argus.core.sessions

import dev.houwert.argus.kit.protocol.generated.NewAgentWorkspace
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import kotlin.test.Test
import kotlin.test.assertEquals

class StartWorkspaceTest {
  @Test fun projectRootFollowsItsDefault() {
    val root = session("root", kind = RemoteSessionKind.projectRoot)
    assertEquals(StartWorkspace.Kind.Current, StartWorkspace.defaultKind(root))
    assertEquals(StartWorkspace.Kind.Worktree, StartWorkspace.defaultKind(root.copy(newAgentWorkspace = NewAgentWorkspace.worktree)))
    assertEquals(StartWorkspace.Kind.Current, StartWorkspace.defaultKind(root.copy(newAgentWorkspace = NewAgentWorkspace.current)))
  }

  @Test fun aWorktreeStaysInItself() {
    val worktree = session("wt").copy(newAgentWorkspace = NewAgentWorkspace.worktree)
    assertEquals(StartWorkspace.Kind.Current, StartWorkspace.defaultKind(worktree))
    assertEquals(StartWorkspace.Kind.Current, StartWorkspace.defaultKind(null))
  }
}
