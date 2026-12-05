package dev.houwert.argus.core.git

import dev.houwert.argus.kit.util.DiffParser
import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Assume.assumeTrue

class WorkingCopyTest {
  @Test
  fun parsesShortStatus() {
    val entries = WorkingCopyStatus.parse(
      "M  staged.kt\n M dirty.kt\nMM both.kt\n?? new file.txt\nR  old.kt -> new.kt\nUU clash.kt\n M \"\\303\\251t\\303\\251.md\"\n?? \"a b\\\"c\"\n",
    )
    val copy = WorkingCopy.of(entries)
    assertEquals(listOf("staged.kt", "both.kt", "new.kt"), copy.staged.map { it.path })
    assertEquals(listOf("dirty.kt", "both.kt", "new file.txt", "été.md", "a b\"c"), copy.unstaged.map { it.path })
    assertEquals(listOf("clash.kt"), copy.conflicted.map { it.path })
    assertEquals("old.kt", entries.first { it.path == "new.kt" }.origPath)
    assertEquals("R", entries.first { it.path == "new.kt" }.badge(staged = true))
  }

  @Test
  fun unquotesOctalUtf8() {
    assertEquals("été.md", WorkingCopyStatus.unquote("\"\\303\\251t\\303\\251.md\""))
  }

  private val diff = """
    diff --git a/f.txt b/f.txt
    index 1111111..2222222 100644
    --- a/f.txt
    +++ b/f.txt
    @@ -1,4 +1,4 @@ fun main
     one
    -two
    -three
    +TWO
    +THREE
     four
  """.trimIndent() + "\n"

  @Test
  fun hunkPatchKeepsTheHeader() {
    val file = DiffParser.parse(diff).single()
    val patch = PatchBuilder.hunk(file, file.hunks.single())
    assertTrue(patch.startsWith("diff --git a/f.txt b/f.txt\n--- a/f.txt\n+++ b/f.txt\n@@ -1,4 +1,4 @@ fun main\n"), patch)
    assertTrue(patch.endsWith(" four\n"))
  }

  @Test
  fun forwardLinesTurnSkippedRemovalsIntoContext() {
    val file = DiffParser.parse(diff).single()
    val hunk = file.hunks.single()
    val two = hunk.lines.first { it.text == "two" }.id
    val bigTwo = hunk.lines.first { it.text == "TWO" }.id
    val patch = PatchBuilder.lines(file, hunk, setOf(two, bigTwo), PatchBuilder.Direction.Forward)!!
    assertEquals(
      "@@ -1,4 +1,4 @@ fun main\n one\n-two\n three\n+TWO\n four\n",
      patch.substringAfter("+++ b/f.txt\n"),
    )
  }

  @Test
  fun reverseLinesTurnSkippedAdditionsIntoContext() {
    val file = DiffParser.parse(diff).single()
    val hunk = file.hunks.single()
    val bigThree = hunk.lines.first { it.text == "THREE" }.id
    val patch = PatchBuilder.lines(file, hunk, setOf(bigThree), PatchBuilder.Direction.Reverse)!!
    assertEquals("@@ -1,3 +1,4 @@ fun main\n one\n TWO\n+THREE\n four\n", patch.substringAfter("+++ b/f.txt\n"))
  }

  @Test
  fun noSelectedChangeIsNoPatch() {
    val file = DiffParser.parse(diff).single()
    val hunk = file.hunks.single()
    val context = hunk.lines.first { it.text == "one" }.id
    assertNull(PatchBuilder.lines(file, hunk, setOf(context), PatchBuilder.Direction.Forward))
  }

  /** The patches against git itself: stage one line, then unstage it again. */
  @Test
  fun linePatchesApplyWithGit() {
    assumeTrue(runCatching { git(File("."), "--version") }.isSuccess)
    val repo = Files.createTempDirectory("argus-patch").toFile()
    try {
      git(repo, "init", "-q")
      File(repo, "f.txt").writeText("one\ntwo\nthree\nfour\n")
      git(repo, "add", "f.txt")
      git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")
      File(repo, "f.txt").writeText("one\nTWO\nthree\nFOUR\n")

      val file = DiffParser.parse(git(repo, "diff")).single()
      val hunk = file.hunks.single()
      val picks = hunk.lines.filter { it.text == "two" || it.text == "TWO" }.map { it.id }.toSet()
      git(repo, "apply", "--cached", stdin = PatchBuilder.lines(file, hunk, picks, PatchBuilder.Direction.Forward)!!)
      assertEquals("one\nTWO\nthree\nfour\n", git(repo, "show", ":f.txt"))

      val staged = DiffParser.parse(git(repo, "diff", "--cached")).single()
      val stagedHunk = staged.hunks.single()
      val unpick = stagedHunk.lines.filter { it.text == "two" || it.text == "TWO" }.map { it.id }.toSet()
      git(repo, "apply", "--cached", "--reverse", stdin = PatchBuilder.lines(staged, stagedHunk, unpick, PatchBuilder.Direction.Reverse)!!)
      assertEquals("one\ntwo\nthree\nfour\n", git(repo, "show", ":f.txt"))
    } finally {
      repo.deleteRecursively()
    }
  }

  private fun git(dir: File, vararg args: String, stdin: String? = null): String {
    val process = ProcessBuilder(listOf("git", *args)).directory(dir).redirectErrorStream(true).start()
    stdin?.let { process.outputStream.use { out -> out.write(it.toByteArray()) } } ?: process.outputStream.close()
    val out = process.inputStream.bufferedReader().readText()
    check(process.waitFor() == 0) { "git ${args.joinToString(" ")}: $out" }
    return out
  }
}
