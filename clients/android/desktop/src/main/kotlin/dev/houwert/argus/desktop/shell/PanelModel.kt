package dev.houwert.argus.desktop.shell

import dev.houwert.argus.kit.storage.Preferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer

/** One session's runtime panel as it was left: open or not, its tabs, the one in front and its width. */
@Serializable
data class PanelState(
  val open: Boolean = false,
  val tabs: List<SavedTab> = emptyList(),
  val selected: String? = null,
  val width: Float? = null,
) {
  @Serializable
  data class SavedTab(val tab: String, val arg: String? = null) {
    val ref: PanelTabRef get() = PanelTabRef(tab, arg)
  }

  val refs: List<PanelTabRef> get() = tabs.map { it.ref }
  val selectedRef: PanelTabRef? get() = refs.firstOrNull { it.key == selected } ?: refs.firstOrNull()
}

/**
 * The runtime panel of each session (or of the screens off one, under [GLOBAL]): closed until
 * the user opens it, kept per session across launches, like the Mac's side panel.
 */
class PanelModel(private val preferences: Preferences?) {
  private val _states = MutableStateFlow(preferences?.decode(KEY, serializer) ?: emptyMap())
  val states: StateFlow<Map<String, PanelState>> = _states.asStateFlow()

  fun state(session: String?): PanelState = _states.value[key(session)] ?: PanelState()

  fun toggle(session: String?) = edit(session) { it.copy(open = !it.open) }

  fun setOpen(session: String?, open: Boolean) = edit(session) { it.copy(open = open) }

  /** Opens [ref] (adding it when it isn't open yet) and puts it in front. */
  fun open(session: String?, ref: PanelTabRef) = edit(session) { state ->
    val tabs = if (state.refs.any { it.key == ref.key }) state.tabs else state.tabs + PanelState.SavedTab(ref.tab, ref.arg)
    state.copy(open = true, tabs = tabs, selected = ref.key)
  }

  fun select(session: String?, ref: PanelTabRef) = edit(session) { it.copy(selected = ref.key) }

  /** Closes [ref]; its neighbour comes to the front, and the panel closes with its last tab. */
  fun close(session: String?, ref: PanelTabRef) = edit(session) { state ->
    val index = state.refs.indexOfFirst { it.key == ref.key }
    if (index < 0) return@edit state
    val tabs = state.tabs.filterIndexed { i, _ -> i != index }
    val selected = if (state.selected == ref.key) tabs.getOrNull(index.coerceAtMost(tabs.size - 1))?.ref?.key else state.selected
    state.copy(tabs = tabs, selected = selected, open = state.open && tabs.isNotEmpty())
  }

  /** Puts [with] where [ref] was, keeping it in front if it was. */
  fun replace(session: String?, ref: PanelTabRef, with: PanelTabRef) = edit(session) { state ->
    val tabs = state.tabs.map { if (it.ref.key == ref.key) PanelState.SavedTab(with.tab, with.arg) else it }.distinctBy { it.ref.key }
    state.copy(tabs = tabs, selected = if (state.selected == ref.key) with.key else state.selected)
  }

  fun setWidth(session: String?, width: Float) = edit(session) { it.copy(width = width.coerceIn(MIN_WIDTH, MAX_WIDTH)) }

  private fun edit(session: String?, change: (PanelState) -> PanelState) {
    _states.update { it + (key(session) to change(it[key(session)] ?: PanelState())) }
    preferences?.encode(_states.value, serializer, KEY)
  }

  companion object {
    const val GLOBAL = "global"
    const val MIN_WIDTH = 280f
    const val IDEAL_WIDTH = 420f
    const val MAX_WIDTH = 1200f
    private const val KEY = "desktop.panels"
    private val serializer = MapSerializer(String.serializer(), PanelState.serializer())

    fun key(session: String?) = session ?: GLOBAL
  }
}
