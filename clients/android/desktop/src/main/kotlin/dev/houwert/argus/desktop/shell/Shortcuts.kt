package dev.houwert.argus.desktop.shell

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyShortcut
import dev.houwert.argus.desktopkit.platform.DesktopShell

/** The app's keyboard shortcuts, one place for the menu bar, the palette's hints and Settings. Ctrl on Windows and Linux. */
enum class DesktopShortcut(val title: String, val key: Key, val label: String, val shift: Boolean = false, val alt: Boolean = false) {
  Palette("Command Palette", Key.K, "K"),
  NewSession("New Session", Key.N, "N"),
  AddProject("Add Project", Key.O, "O"),
  Settings("Settings", Key.Comma, ","),
  Home("Home", Key.One, "1"),
  Inbox("Inbox", Key.Two, "2"),
  Agents("Agents", Key.Three, "3"),
  Teammates("Teammates", Key.Four, "4"),
  Back("Back", Key.LeftBracket, "["),
  Forward("Forward", Key.RightBracket, "]"),
  SidePanel("Toggle Side Panel", Key.Backslash, "\\"),
  Quit("Quit Argus", Key.Q, "Q");

  /** Cmd on a Mac (dev builds), Ctrl elsewhere. */
  val keyShortcut: KeyShortcut
    get() = if (DesktopShell.os == DesktopShell.Os.Mac) KeyShortcut(key, meta = true, shift = shift, alt = alt)
    else KeyShortcut(key, ctrl = true, shift = shift, alt = alt)

  /** "Ctrl+K", or "⌘K" on a Mac. */
  val hint: String
    get() {
      val mac = DesktopShell.os == DesktopShell.Os.Mac
      val parts = buildList {
        add(if (mac) "⌘" else "Ctrl")
        if (shift) add(if (mac) "⇧" else "Shift")
        if (alt) add(if (mac) "⌥" else "Alt")
        add(label)
      }
      return if (mac) parts.joinToString("") else parts.joinToString("+")
    }
}
