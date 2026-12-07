package dev.houwert.argus.desktopkit.browser

import java.util.prefs.Preferences

/** What each session's browser was last doing this launch, and the viewport picked, which persists. */
class BrowserState(
  /** The user-preferences node the viewport persists in, e.g. `dev/houwert/argus/desktop/runtime`. */
  prefsNode: String,
) {
  private val prefs = runCatching { Preferences.userRoot().node(prefsNode) }.getOrNull()

  /** The page each session's browser was last on, so returning to it doesn't reload. */
  val urls = mutableMapOf<String, String>()
  /** Sessions whose browser loaded its start URL this launch. */
  val opened = mutableSetOf<String>()

  var preset: String
    get() = prefs?.get("browser.preset", "desktop") ?: "desktop"
    set(value) { prefs?.put("browser.preset", value) }
}
