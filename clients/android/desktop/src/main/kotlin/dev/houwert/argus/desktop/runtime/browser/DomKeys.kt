package dev.houwert.argus.desktop.runtime.browser

import androidx.compose.ui.input.key.Key

/** A key as the DOM's `KeyboardEvent.key`: a named key, else the character it types; null for neither. */
internal fun domKey(key: Key, codePoint: Int): String? {
  named[key]?.let { return it }
  if (codePoint <= 0x1f || codePoint == 0x7f || codePoint in 0xF700..0xF8FF) return null
  return String(Character.toChars(codePoint))
}

private val named = mapOf(
  Key.Enter to "Enter", Key.NumPadEnter to "Enter", Key.Tab to "Tab", Key.Backspace to "Backspace",
  Key.Delete to "Delete", Key.Escape to "Escape", Key.DirectionUp to "ArrowUp", Key.DirectionDown to "ArrowDown",
  Key.DirectionLeft to "ArrowLeft", Key.DirectionRight to "ArrowRight", Key.MoveHome to "Home", Key.MoveEnd to "End",
  Key.PageUp to "PageUp", Key.PageDown to "PageDown", Key.Insert to "Insert",
  Key.ShiftLeft to "Shift", Key.ShiftRight to "Shift", Key.CtrlLeft to "Control", Key.CtrlRight to "Control",
  Key.AltLeft to "Alt", Key.AltRight to "Alt", Key.MetaLeft to "Meta", Key.MetaRight to "Meta",
  Key.F1 to "F1", Key.F2 to "F2", Key.F3 to "F3", Key.F4 to "F4", Key.F5 to "F5", Key.F6 to "F6",
  Key.F7 to "F7", Key.F8 to "F8", Key.F9 to "F9", Key.F10 to "F10", Key.F11 to "F11", Key.F12 to "F12",
)
