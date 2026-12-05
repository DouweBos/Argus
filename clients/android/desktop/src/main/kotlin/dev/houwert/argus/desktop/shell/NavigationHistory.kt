package dev.houwert.argus.desktop.shell

import dev.houwert.argus.core.routing.ArgusRoute
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The window's routes, back and forward, as a browser keeps them. Repeating the route on screen is no step. */
class NavigationHistory(start: ArgusRoute, private val limit: Int = 100) {
  private val back = ArrayDeque<ArgusRoute>()
  private val forward = ArrayDeque<ArgusRoute>()
  private val _current = MutableStateFlow(start)
  val current: StateFlow<ArgusRoute> = _current.asStateFlow()
  private val _canGoBack = MutableStateFlow(false)
  val canGoBack: StateFlow<Boolean> = _canGoBack.asStateFlow()
  private val _canGoForward = MutableStateFlow(false)
  val canGoForward: StateFlow<Boolean> = _canGoForward.asStateFlow()

  fun push(route: ArgusRoute) {
    if (route == _current.value) return
    back.addLast(_current.value)
    if (back.size > limit) back.removeFirst()
    forward.clear()
    move(route)
  }

  /** Swaps the route on screen without a step: a selection inside a screen catching up. */
  fun replace(route: ArgusRoute) = move(route)

  fun goBack(): Boolean {
    val previous = back.removeLastOrNull() ?: return false
    forward.addLast(_current.value)
    move(previous)
    return true
  }

  fun goForward(): Boolean {
    val next = forward.removeLastOrNull() ?: return false
    back.addLast(_current.value)
    move(next)
    return true
  }

  /** Drops every step that [gone] matches, e.g. a deleted session's routes. */
  fun forget(gone: (ArgusRoute) -> Boolean, fallback: ArgusRoute = ArgusRoute.Home) {
    back.removeAll(gone)
    forward.removeAll(gone)
    if (gone(_current.value)) move(back.removeLastOrNull() ?: fallback)
    else refresh()
  }

  private fun move(route: ArgusRoute) {
    _current.value = route
    refresh()
  }

  private fun refresh() {
    _canGoBack.value = back.isNotEmpty()
    _canGoForward.value = forward.isNotEmpty()
  }
}
