package dev.houwert.argus.core.git

import dev.houwert.argus.kit.protocol.generated.GitCommit
import kotlin.test.Test
import kotlin.test.assertEquals

class GitHistoryTest {
  private fun commit(hash: String, parents: String, refs: String = "") =
    GitCommit(hash, hash, "a", "a@x", "", "a", "a@x", "", parents, "t", "subject $hash", refs, "")

  @Test
  fun readsDecorations() {
    assertEquals(
      listOf(
        RefLabel("main", RefLabel.Kind.Head),
        RefLabel("origin/main", RefLabel.Kind.Remote),
        RefLabel("v1.0", RefLabel.Kind.Tag),
        RefLabel("feature/x", RefLabel.Kind.Branch),
      ),
      GitHistory.refs("HEAD -> main, origin/main, origin/HEAD, tag: v1.0, feature/x"),
    )
    assertEquals(listOf(RefLabel("HEAD", RefLabel.Kind.Head)), GitHistory.refs("HEAD"))
  }

  @Test
  fun filtersToWhatARefReaches() {
    val commits = listOf(
      commit("f2", "f1", "feature"),
      commit("m2", "m1", "HEAD -> main"),
      commit("f1", "m1"),
      commit("m1", "", "tag: v1"),
    )
    assertEquals(listOf("f2", "f1", "m1"), GitHistory.entries(commits, "feature").map { it.commit.hash })
    assertEquals(listOf("m1"), GitHistory.entries(commits, "v1").map { it.commit.hash })
    assertEquals(emptyList(), GitHistory.entries(commits, "gone"))
    assertEquals(4, GitHistory.entries(commits).size)
  }
}
