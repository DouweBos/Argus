package dev.houwert.argus.core.code

import kotlin.test.Test
import kotlin.test.assertEquals

class FileTreeTest {
  private val tree = FileTree.of(listOf("src/b.kt", "README.md", "src/a/c.kt", "Build.gradle", "docs/x.md"))

  @Test
  fun foldersComeFirstAndStayClosed() {
    assertEquals(listOf("docs", "src", "Build.gradle", "README.md"), tree.rows(emptySet()).map { it.path })
  }

  @Test
  fun expandingShowsChildrenAtDepth() {
    val rows = tree.rows(setOf("src", "src/a"))
    assertEquals(listOf("docs", "src", "src/a", "src/a/c.kt", "src/b.kt", "Build.gradle", "README.md"), rows.map { it.path })
    assertEquals(2, rows.first { it.path == "src/a/c.kt" }.depth)
  }

  @Test
  fun ancestorsOpenTheWay() {
    assertEquals(setOf("src", "src/a"), FileTree.ancestors("src/a/c.kt"))
    assertEquals(emptySet(), FileTree.ancestors("README.md"))
  }

  @Test
  fun emptyFoldersShowBesideListedFiles() {
    val tree = FileTree.of(listOf("src/a.kt"), folders = setOf("src/empty", "docs"))
    assertEquals(listOf("docs", "src", "src/empty", "src/a.kt"), tree.rows(setOf("src")).map { it.path })
    assertEquals(true, tree.rows(emptySet()).first().node.isDirectory)
  }
}
