package dev.houwert.argus.core.transcript

import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

class SettingsChangeTextTest {
  private fun text(change: String) = decodeMessage(
    """{"id":"c","role":"system","text_blocks":["fallback"],"tool_calls":[],"change":$change}""",
  ).change?.let { SettingsChangeText.text(it) }

  @Test fun aRunnerSwitchNamesTheRunnerThenTheModel() {
    assertEquals("Switched to Codex · gpt-5.5", text("""{"runner":{"from":"Claude Code","to":"Codex"},"model":{"from":"claude-opus-5-5","to":"gpt-5.5"}}"""))
    assertEquals("Switched to Codex", text("""{"runner":{"from":"Claude Code","to":"Codex"},"model":{"from":"claude-opus-5-5","to":null}}"""))
  }

  @Test fun aModelChangeUsesThePickersShortName() {
    assertEquals("Model changed to Sonnet 5.5", text("""{"model":{"from":"claude-opus-5-5","to":"claude-sonnet-5-5"}}"""))
    assertEquals("Model changed to Default", text("""{"model":{"from":"claude-opus-5-5","to":null}}"""))
  }

  @Test fun anEffortChangeNamesTheLevel() {
    assertEquals("Effort changed to High", text("""{"effort":{"from":null,"to":"high"}}"""))
    assertEquals("Effort changed to Default", text("""{"effort":{"from":"high","to":null}}"""))
  }

  @Test fun bothTogetherReadAsOne() {
    assertEquals("Sonnet 5.5 · High effort", text("""{"model":{"from":null,"to":"claude-sonnet-5-5"},"effort":{"from":null,"to":"high"}}"""))
  }

  @Test fun anEmptyChangeHasNoLine() {
    assertNull(text("{}"))
  }
}
