package dev.houwert.argus.desktop.shell

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.vector.ImageVector
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.desktop.automations.registerAutomations
import dev.houwert.argus.desktop.code.registerCode
import dev.houwert.argus.desktop.git.registerGit
import dev.houwert.argus.desktop.runtime.registerRuntime
import kotlinx.coroutines.flow.StateFlow

/** What a panel plugged into the shell can read and do; the shell implements it. */
interface ShellContext {
  val host: HostStore
  /** The route on screen; the single source of truth for what the window shows. */
  val route: StateFlow<ArgusRoute>
  /** One navigation per user action. */
  fun navigate(to: ArgusRoute)
  /** Opens [tab] (an instance of it when [arg] is set) in the runtime panel of the session on screen and shows it. */
  fun openRuntimeTab(tab: String, arg: String? = null)
  fun openExternal(url: String)
  fun openPath(path: String)
  fun reveal(path: String)
}

/** One open tab in the runtime panel: a [RuntimeTab.id], and which instance for a [RuntimeTab.multiple] kind. */
data class PanelTabRef(val tab: String, val arg: String? = null) {
  val key: String get() = if (arg == null) tab else "$tab:$arg"

  /** The "+" menu's ask for a new instance of a [RuntimeTab.multiple] kind; its owner makes one and [RuntimeTabScope.adopt]s it. */
  val isFresh: Boolean get() = arg?.startsWith(FRESH) == true

  companion object {
    const val FRESH = "new-"
  }
}

/** What a runtime tab's content is given. */
class RuntimeTabScope(
  val context: ShellContext,
  val route: ArgusRoute,
  /** The session whose panel this is; null off a session. */
  val sessionId: String?,
  /** The instance shown, for a [RuntimeTab.multiple] kind. */
  val arg: String?,
  /** Closes this tab. */
  val close: () -> Unit,
  /** Swaps a fresh tab ([PanelTabRef.isFresh]) for the instance its owner made, e.g. the new terminal's id. */
  val adopt: (arg: String) -> Unit,
)

/**
 * A kind of tab in the right runtime panel (terminal, browser, device, diff, files). Registered by
 * the area that owns it; the shell owns the strip, the panel's size and which tabs are open.
 */
class RuntimeTab(
  val id: String,
  val title: String,
  val icon: ImageVector,
  /** Place in the "+" menu and the strip; lower first. */
  val order: Int,
  /** Several open at once, each with its own [PanelTabRef.arg] (a terminal's PTY id). */
  val multiple: Boolean = false,
  /** Offered beside [route]: most kinds need a session. */
  val available: (ArgusRoute) -> Boolean = { it.sessionId != null },
  /** An instance's strip title; the kind's [title] by default. */
  val instanceTitle: (RuntimeTabScope) -> String = { title },
  val content: @Composable (RuntimeTabScope) -> Unit,
)

/** What a center view's content is given. */
class CenterScope(val context: ShellContext, val route: ArgusRoute)

/** Fills the center panel for the routes it [handles]; the shell's own views cover the rest. */
class CenterView(
  val id: String,
  val handles: (ArgusRoute) -> Boolean,
  val content: @Composable (CenterScope) -> Unit,
)

/**
 * The panels plugged into the shell from outside it. Each area registers from its own file
 * (`runtime/RuntimeSlots.kt`, `git/GitSlots.kt`, `code/CodeSlots.kt`) so they never touch the shell.
 */
class DesktopSlots {
  private val tabs = linkedMapOf<String, RuntimeTab>()
  private val centers = linkedMapOf<String, CenterView>()

  fun register(tab: RuntimeTab) {
    require(tab.id !in tabs) { "Runtime tab ${tab.id} is registered twice" }
    tabs[tab.id] = tab
  }

  fun register(view: CenterView) {
    require(view.id !in centers) { "Center view ${view.id} is registered twice" }
    centers[view.id] = view
  }

  val runtimeTabs: List<RuntimeTab> get() = tabs.values.sortedBy { it.order }

  fun runtimeTab(id: String): RuntimeTab? = tabs[id]

  /** The kinds the "+" menu offers beside [route], in order. */
  fun runtimeTabs(route: ArgusRoute): List<RuntimeTab> = runtimeTabs.filter { it.available(route) }

  /** The registered view for [route]; null when the shell draws it itself. First registered wins. */
  fun center(route: ArgusRoute): CenterView? = centers.values.firstOrNull { it.handles(route) }

  companion object {
    /** Every area's panels. */
    fun standard(): DesktopSlots = DesktopSlots().apply {
      registerRuntime()
      registerGit()
      registerCode()
      registerAutomations()
    }
  }
}
