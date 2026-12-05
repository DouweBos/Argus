package dev.houwert.argus.core.code

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.LspPosition
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.runTest

class CodeLanguageTest {
  @Test
  fun offsetsAndPositionsRoundTrip() {
    val text = "ab\ncdé\n\nx"
    assertEquals(LspPosition(1, 2), LspText.position(text, 5))
    assertEquals(5, LspText.offset(text, LspPosition(1, 2)))
    assertEquals(LspPosition(3, 0), LspText.position(text, 8))
    // A character past the line's end stops at it.
    assertEquals(6, LspText.offset(text, LspPosition(1, 99)))
  }

  @Test
  fun opensOnceThenSendsChanges() = runTest {
    val fake = FakeBackend()
    val lsp = CodeLanguage("s1") { fake }
    lsp.sync("a.ts", "x", 1)
    lsp.sync("a.ts", "x", 1)
    lsp.sync("a.ts", "xy", 2)
    lsp.sync("notes.txt", "n", 1)
    assertEquals(1, fake.count(Commands.LspDidOpen))
    assertEquals(1, fake.count(Commands.LspDidChange))
    lsp.close("a.ts")
    assertEquals(1, fake.count(Commands.LspDidClose))
    assertNull(CodeLanguage.languageId("notes.txt"))
  }

  @Test
  fun keepsOnlyItsOwnDiagnostics() {
    val lsp = CodeLanguage("s1") { null }
    val payload = ProtocolJson.json.parseToJsonElement(
      """{"relativePath":"a.ts","diagnostics":[{"range":{"start":{"line":0,"character":0},"end":{"line":0,"character":1}},"severity":"error","message":"bad"}]}""",
    )
    lsp.receive("lsp:diagnostics:other", listOf(payload))
    assertEquals(emptyMap(), lsp.diagnostics.value)
    lsp.receive("lsp:diagnostics:s1", listOf(payload))
    assertEquals("bad", lsp.diagnostics.value["a.ts"]!!.single().message)
  }
}
