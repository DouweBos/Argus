package dev.houwert.argus.core.devices

/**
 * Turns an off-screen text field's edits into what the device should get. Gboard
 * keeps the word being typed as a composition, so plain-ASCII compositions go out
 * as they grow (and shrink, as Backspaces); anything else — kana on its way to
 * kanji — waits until the input method commits it.
 */
class KeyboardForwarder(private val onText: (String) -> Unit, private val onKey: (String) -> Unit) {
  /** The part of the current composition the device already has. */
  private var sent = ""

  /** The field's text past its sentinel; [composing] while the input method still holds it. */
  fun edit(text: String, composing: Boolean) {
    if (composing && !isAscii(text)) return
    if (text.startsWith(sent)) {
      forward(text.drop(sent.length))
    } else if (composing && sent.startsWith(text)) {
      repeat(sent.length - text.length) { onKey("Backspace") }
    } else {
      repeat(sent.length) { onKey("Backspace") }
      forward(text)
    }
    sent = if (composing) text else ""
  }

  /** The sentinel itself was deleted: a Backspace past everything typed here. */
  fun deletedPastStart() {
    repeat(sent.length) { onKey("Backspace") }
    if (sent.isEmpty()) onKey("Backspace")
    sent = ""
  }

  private fun forward(text: String) {
    text.split("\n").forEachIndexed { index, line ->
      if (index > 0) onKey("Enter")
      if (line.isNotEmpty()) onText(line)
    }
  }

  private fun isAscii(text: String) = text.all { it.code in 0x20..0x7e }
}
