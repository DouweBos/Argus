package dev.houwert.argus.desktop.shell

import androidx.navigation.NavHostController
import dev.houwert.argus.app.navigation.AppSection
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.navigation.Router
import dev.houwert.argus.core.routing.ArgusRoute

/**
 * The shared screens' [Router] on the desktop: a push to a screen with a window route navigates
 * the window, so the route stays the one source of truth; the rest stack in the center, under
 * the screen that pushed them. Back pops that stack first, then the window's history.
 */
class DesktopRouter(private val window: Window) : Router() {
  /** What the router drives in the window around it. */
  interface Window {
    fun destination(route: Route): DesktopDestination
    fun navigate(to: ArgusRoute)
    fun openRuntimeTab(tab: String, arg: String?)
    fun newSession(repoRoot: String?)
    fun back()
  }

  private var stack: NavHostController? = null

  /** The center's stack, while one is on screen. */
  fun attach(controller: NavHostController) {
    stack = controller
    register(AppSection.Home, controller)
  }

  fun detach(controller: NavHostController) {
    if (stack === controller) stack = null
    unregister(AppSection.Home, controller)
  }

  override fun push(route: Route) {
    when (val destination = window.destination(route)) {
      is DesktopDestination.Window -> window.navigate(destination.route)
      is DesktopDestination.RuntimeTab -> window.openRuntimeTab(destination.tab, destination.arg)
      is DesktopDestination.NewSession -> window.newSession(destination.repoRoot)
      DesktopDestination.Stack -> super.push(route)
    }
  }

  override fun open(route: Route, section: AppSection) = push(route)

  override fun show(section: AppSection) = push(section.root)

  override fun selectTab(tab: AppSection) = show(tab)

  override fun pop() {
    val controller = stack
    if (controller?.previousBackStackEntry != null) controller.popBackStack() else window.back()
  }

  override fun replaceTop(route: Route, count: Int) {
    val controller = stack
    // A finished flow (a created session, a saved automation) leaves the stack for the window route.
    if (window.destination(route) is DesktopDestination.Stack && controller != null) {
      super.replaceTop(route, count)
    } else {
      repeat(count) { if (controller?.previousBackStackEntry != null) controller.popBackStack() }
      push(route)
    }
  }

  override fun showAssistant(shown: Boolean) {
    if (shown) window.navigate(ArgusRoute.Assistant)
  }
}
