package dev.houwert.argus.desktop.code

import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ExternalPasteTest {
  private val dir = Files.createTempDirectory("paste").toFile()
  private val worktree = File(dir, "worktree").apply { mkdirs() }
  private val outside = File(dir, "outside").apply { mkdirs() }

  @AfterTest
  fun cleanUp() { dir.deleteRecursively() }

  @Test
  fun theLatestCopyWins() {
    val own = FileClipboard.Entry("s1", "src/a.ts", isFolder = false, cut = false)
    val finder = listOf(File("/home/me/logo.png"))
    assertEquals(PasteSource.InApp(own), PasteSource.choose(own, "s1") { finder })
    // Lost the clipboard since: the entry is gone and the file manager's files paste.
    assertEquals(PasteSource.External(finder), PasteSource.choose(null, "s1") { finder })
    assertEquals(PasteSource.External(finder), PasteSource.choose(own.copy(sessionId = "s2"), "s1") { finder })
    assertNull(PasteSource.choose(null, "s1") { emptyList() })
  }

  @Test
  fun copiesFoldersAndLinksWithoutOverwriting() {
    val pkg = File(outside, "pkg").apply { mkdirs() }
    File(pkg, "a.txt").writeText("hi")
    File(pkg, "empty").mkdirs()
    Files.createSymbolicLink(File(pkg, "link").toPath(), File("/etc").toPath())
    File(worktree, "src/pkg").mkdirs()
    val logo = File(outside, "logo.png").apply { writeText("png") }

    val outcome = ExternalPaste.paste(listOf(pkg, logo), worktree, "src", setOf("logo.png"))

    assertEquals(ExternalPaste.Outcome.Pasted(listOf("src/pkg copy", "src/logo copy.png"), listOf("src/pkg copy")), outcome)
    assertEquals("hi", File(worktree, "src/pkg copy/a.txt").readText())
    assertTrue(File(worktree, "src/pkg copy/empty").isDirectory)
    assertTrue(Files.isSymbolicLink(File(worktree, "src/pkg copy/link").toPath()))
    assertEquals("png", File(worktree, "src/logo copy.png").readText())
  }

  @Test
  fun refusesItselfAndGit() {
    File(worktree, "src/lib").mkdirs()
    assertIs<ExternalPaste.Outcome.Refused>(ExternalPaste.paste(listOf(File(worktree, "src")), worktree, "src/lib", emptySet()))
    File(worktree, ".git").mkdirs()
    assertIs<ExternalPaste.Outcome.Refused>(ExternalPaste.paste(listOf(File(outside, "x")), worktree, ".git", emptySet()))
  }
}
