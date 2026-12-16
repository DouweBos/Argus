package dev.houwert.argus.desktop.shell

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyShortcut
import dev.houwert.argus.desktopkit.platform.DesktopShell

/**
 * The app's keyboard shortcuts, one place for the menu bar, the palette's hints and Settings. Ctrl on Windows and Linux.
 * [id] is the Mac catalog's, so `pnpm lint` can check each key against spec/shortcuts.md.
 */
enum class DesktopShortcut(
  val id: String,
  val title: String,
  val key: Key,
  val label: String,
  val shift: Boolean = false,
  val alt: Boolean = false,
  /** Off for a bare Alt chord, which a Mac dev build takes as ⌃⌘, as the Mac app binds it. */
  val ctrl: Boolean = true,
) {
  Palette("app.command-palette", "Command Palette", Key.K, "K"),
  Assistant("app.assistant", "Argus Assistant", Key.A, "A", alt = true, ctrl = false),
  NewSession("app.new-session", "New Session", Key.N, "N"),
  AddProject("app.add-project", "Add Project", Key.O, "O"),
  Settings("app.settings", "Settings", Key.Comma, ","),
  Home("go.home", "Home", Key.One, "1"),
  Inbox("go.inbox", "Inbox", Key.Two, "2"),
  Agents("go.screen./agents", "Agents", Key.Three, "3"),
  Teammates("go.automations", "Teammates", Key.Four, "4"),
  Back("go.back", "Back", Key.LeftBracket, "["),
  Forward("go.forward", "Forward", Key.RightBracket, "]"),
  SidePanel("view.side-panel", "Toggle Side Panel", Key.Backslash, "\\"),
  Quit("app.quit", "Quit Argus", Key.Q, "Q");

  /** Cmd on a Mac (dev builds), Ctrl elsewhere. */
  val keyShortcut: KeyShortcut
    get() = when {
      DesktopShell.os == DesktopShell.Os.Mac && !ctrl -> KeyShortcut(key, ctrl = true, meta = true, shift = shift)
      DesktopShell.os == DesktopShell.Os.Mac -> KeyShortcut(key, meta = true, shift = shift, alt = alt)
      else -> KeyShortcut(key, ctrl = ctrl, shift = shift, alt = alt)
    }

  /** "Ctrl+K", or "⌘K" on a Mac. */
  val hint: String
    get() {
      val mac = DesktopShell.os == DesktopShell.Os.Mac
      val parts = buildList {
        if (mac && !ctrl) add("⌃⌘") else if (ctrl) add(if (mac) "⌘" else "Ctrl")
        if (shift) add(if (mac) "⇧" else "Shift")
        if (alt && !(mac && !ctrl)) add(if (mac) "⌥" else "Alt")
        add(label)
      }
      return if (mac) parts.joinToString("") else parts.joinToString("+")
    }
}
