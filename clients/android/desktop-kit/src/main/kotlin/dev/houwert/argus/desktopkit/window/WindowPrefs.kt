package dev.houwert.argus.desktopkit.window

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.WindowPlacement
import androidx.compose.ui.window.WindowPosition
import androidx.compose.ui.window.WindowState
import java.util.prefs.Preferences

/** The main window's size, position and maximised state, kept between launches in [prefs]. */
class WindowPrefs(private val prefs: Preferences) {
  /** A node of the user's preferences, e.g. `dev/houwert/argus/desktop/window`. */
  constructor(node: String) : this(Preferences.userRoot().node(node))

  fun restore(): WindowState {
    val width = prefs.getFloat(WIDTH, DEFAULT_WIDTH)
    val height = prefs.getFloat(HEIGHT, DEFAULT_HEIGHT)
    val x = prefs.getFloat(X, Float.NaN)
    val y = prefs.getFloat(Y, Float.NaN)
    val maximized = prefs.getBoolean(MAXIMIZED, false)
    return WindowState(
      placement = if (maximized) WindowPlacement.Maximized else WindowPlacement.Floating,
      position = if (x.isNaN() || y.isNaN()) WindowPosition.PlatformDefault else WindowPosition(x.dp, y.dp),
      size = DpSize(width.coerceAtLeast(MIN_WIDTH).dp, height.coerceAtLeast(MIN_HEIGHT).dp),
    )
  }

  fun save(state: WindowState) {
    prefs.putBoolean(MAXIMIZED, state.placement == WindowPlacement.Maximized)
    // A maximised window keeps the floating size it had, to come back to.
    if (state.placement != WindowPlacement.Floating) return
    prefs.putFloat(WIDTH, state.size.width.value)
    prefs.putFloat(HEIGHT, state.size.height.value)
    val position = state.position
    if (position is WindowPosition.Absolute) {
      prefs.putFloat(X, position.x.value)
      prefs.putFloat(Y, position.y.value)
    }
  }

  companion object {
    private const val WIDTH = "width"
    private const val HEIGHT = "height"
    private const val X = "x"
    private const val Y = "y"
    private const val MAXIMIZED = "maximized"
    const val DEFAULT_WIDTH = 1280f
    const val DEFAULT_HEIGHT = 820f
    const val MIN_WIDTH = 720f
    const val MIN_HEIGHT = 480f
  }
}
