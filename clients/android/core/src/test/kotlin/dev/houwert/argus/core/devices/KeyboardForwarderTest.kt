package dev.houwert.argus.core.devices

import kotlin.test.assertEquals
import org.junit.Test

class KeyboardForwarderTest {
  private val out = mutableListOf<String>()
  private val forwarder = KeyboardForwarder(onText = { out += "text:$it" }, onKey = { out += "key:$it" })

  @Test fun latinCompositionsGoOutAsTheyGrowAndShrink() {
    forwarder.edit("h", composing = true)
    forwarder.edit("he", composing = true)
    forwarder.edit("h", composing = true)
    forwarder.edit("hi ", composing = false)
    assertEquals(listOf("text:h", "text:e", "key:Backspace", "text:i "), out)
  }

  @Test fun kanaWaitsForTheInputMethodToCommit() {
    forwarder.edit("に", composing = true)
    forwarder.edit("にほ", composing = true)
    forwarder.edit("日本", composing = false)
    assertEquals(listOf("text:日本"), out)
  }

  @Test fun newlinesAreEnterPresses() {
    forwarder.edit("a\nb", composing = false)
    assertEquals(listOf("text:a", "key:Enter", "text:b"), out)
  }

  @Test fun deletingTheSentinelIsABackspace() {
    forwarder.deletedPastStart()
    forwarder.edit("ab", composing = true)
    forwarder.deletedPastStart()
    assertEquals(listOf("key:Backspace", "text:ab", "key:Backspace", "key:Backspace"), out)
  }
}
