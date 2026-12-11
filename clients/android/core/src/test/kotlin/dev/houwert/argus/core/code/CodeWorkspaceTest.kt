package dev.houwert.argus.core.code

import dev.houwert.argus.core.code.CodeWorkspace.SaveOutcome
import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.bool
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Commands
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest

class CodeWorkspaceTest {
  private fun backend(content: String = "a\\r\\nb\\r\\n", eol: String = "crlf") = FakeBackend().apply {
    reply(Commands.CodeReadFile, """{"content":"$content","hash":"h1","mtimeMs":1,"size":6,"eol":"$eol"}""")
    reply(Commands.CodeWriteFile, """{"ok":true,"hash":"h2","mtimeMs":2}""")
  }

  @Test
  fun editsAreNormalisedAndSavedWithTheFilesLineEndings() = runTest {
    val fake = backend()
    val workspace = CodeWorkspace("s1") { fake }
    val doc = workspace.open("a.kt")!!
    assertEquals("a\nb\n", doc.text)
    assertFalse(doc.isDirty)
    workspace.edit("a.kt", "a\nB\n")
    val edited = workspace.documents.value["a.kt"]!!
    assertTrue(edited.isDirty)
    assertEquals(2, edited.version)
    assertEquals(SaveOutcome.Saved, workspace.save("a.kt"))
    val sent = fake.params(Commands.CodeWriteFile)!!
    assertEquals("a\r\nB\r\n", sent.string("content"))
    assertEquals("h1", sent.string("baseHash"))
    val saved = workspace.documents.value["a.kt"]!!
    assertFalse(saved.isDirty)
    assertEquals("h2", saved.disk.hash)
  }

  @Test
  fun aFileChangedOnDiskIsAConflictUntilForced() = runTest {
    val fake = backend("x", "lf").apply { reply(Commands.CodeWriteFile, """{"ok":false,"conflict":{"hash":"other"}}""") }
    val workspace = CodeWorkspace("s1") { fake }
    workspace.open("a.kt")
    workspace.edit("a.kt", "y")
    assertEquals(SaveOutcome.Conflict, workspace.save("a.kt"))
    fake.reply(Commands.CodeWriteFile, """{"ok":true,"hash":"h3"}""")
    assertEquals(SaveOutcome.Saved, workspace.save("a.kt", force = true))
    assertEquals(true, fake.params(Commands.CodeWriteFile)!!.bool("force"))
  }

  @Test
  fun closingPicksTheNeighbour() = runTest {
    val workspace = CodeWorkspace("s1") { backend("x", "lf") }
    for (p in listOf("a", "b", "c")) workspace.open(p)
    assertEquals("c", workspace.close("b"))
    assertEquals("a", workspace.close("c"))
    assertEquals(null, workspace.close("a"))
  }

  @Test
  fun aRenamedFolderTakesItsTabsAndUnsavedEditsAlong() = runTest {
    val fake = backend("x", "lf").apply { reply(Commands.ListSessionFiles, """["lib/a.kt","lib/b.kt","README.md"]""") }
    val workspace = CodeWorkspace("s1") { fake }
    for (p in listOf("README.md", "src/a.kt", "src/b.kt")) workspace.open(p)
    workspace.edit("src/a.kt", "edited")
    assertEquals(null, workspace.move("src", "lib"))
    assertEquals(true, fake.params(Commands.MovePath)!!.bool("exclusive"))
    assertEquals(listOf("README.md", "lib/a.kt", "lib/b.kt"), workspace.tabs.value)
    val moved = workspace.documents.value["lib/a.kt"]!!
    assertEquals("lib/a.kt", moved.path)
    assertTrue(moved.isDirty)
  }

  @Test
  fun aFailedMoveLeavesTabsAlone() = runTest {
    val fake = backend("x", "lf").apply { fail(Commands.MovePath) }
    val workspace = CodeWorkspace("s1") { fake }
    workspace.open("a.kt")
    assertEquals("scripted failure", workspace.move("a.kt", "b.kt"))
    assertEquals(listOf("a.kt"), workspace.tabs.value)
  }

  @Test
  fun deletingAFolderClosesItsTabs() = runTest {
    val fake = backend("x", "lf").apply { reply(Commands.ListSessionFiles, """["srcs/c.kt"]""") }
    val workspace = CodeWorkspace("s1") { fake }
    for (p in listOf("src/a.kt", "srcs/c.kt")) workspace.open(p)
    assertEquals(null, workspace.remove("src"))
    assertEquals(listOf("srcs/c.kt"), workspace.tabs.value)
    assertFalse("src/a.kt" in workspace.documents.value)
  }

  @Test
  fun creatingRefusesWhatIsAlreadyThere() = runTest {
    val fake = backend().apply { reply(Commands.StatPath, """{"kind":"file"}""") }
    val workspace = CodeWorkspace("s1") { fake }
    assertEquals("\u201ca.kt\u201d is already here.", workspace.createFile("src/a.kt"))
    assertEquals(0, fake.count(Commands.WriteFileBytes))
    fake.reply(Commands.StatPath, "null")
    fake.reply(Commands.ListSessionFiles, "[]")
    assertEquals(null, workspace.createFolder("src/empty"))
    assertEquals(setOf("src/empty"), workspace.emptyFolders.value)
    assertEquals(setOf("src"), workspace.childNames(""))
  }
}
