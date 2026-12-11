package dev.houwert.argus.core.code

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class FileNamesTest {
  @Test
  fun duplicatesAreNamedAsFinderDoes() {
    assertEquals("Button copy.tsx", FileNames.duplicate("Button.tsx", false, emptySet()))
    assertEquals("Button copy 2.tsx", FileNames.duplicate("Button.tsx", false, setOf("Button copy.tsx")))
    assertEquals("Button copy 3.tsx", FileNames.duplicate("Button.tsx", false, setOf("Button copy.tsx", "Button copy 2.tsx")))
    assertEquals("a.test copy.ts", FileNames.duplicate("a.test.ts", false, emptySet()))
    assertEquals(".env copy", FileNames.duplicate(".env", false, emptySet()))
    assertEquals("v1.2 copy", FileNames.duplicate("v1.2", true, emptySet()))
    assertEquals("src copy 2", FileNames.duplicate("src", true, setOf("src copy")))
  }

  @Test
  fun namesAreValidated() {
    assertEquals(FileNames.Validation.Empty, FileNames.validate("  ", true))
    assertEquals(FileNames.Validation.Valid("new.ts"), FileNames.validate(" new.ts ", false))
    assertEquals(FileNames.Validation.Valid("lib/new.ts"), FileNames.validate("lib/new.ts", true))
    assertIs<FileNames.Validation.Invalid>(FileNames.validate("lib/new.ts", false))
    for (bad in listOf("/abs", "a//b", "..", "../up", ".git")) assertIs<FileNames.Validation.Invalid>(FileNames.validate(bad, true), bad)
  }

  @Test
  fun pathsMove() {
    assertEquals("a/b", FileNames.parent("a/b/c.ts"))
    assertEquals("", FileNames.parent("c.ts"))
    assertEquals("lib/a.ts", FileNames.moved("src/a.ts", "src", "lib"))
    assertEquals(null, FileNames.moved("srcs/a.ts", "src", "lib"))
  }
}
