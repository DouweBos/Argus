package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.CustomWidget
import dev.houwert.argus.kit.protocol.generated.Events
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.OpenedAssistant
import dev.houwert.argus.kit.protocol.generated.WidgetComposeIntent
import dev.houwert.argus.kit.protocol.generated.WidgetTemplate
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** The connected computer's custom widgets and the templates to start one from, live through `widgets.changed`. */
class WidgetsStore(val host: HostStore) {
  private val _widgets = MutableStateFlow(emptyList<CustomWidget>())
  val widgets: StateFlow<List<CustomWidget>> = _widgets.asStateFlow()
  private val _templates = MutableStateFlow(emptyList<WidgetTemplate>())
  val templates: StateFlow<List<WidgetTemplate>> = _templates.asStateFlow()
  /** Until loaded, an empty list means "not known", not "none". */
  private val _loaded = MutableStateFlow(false)
  val loaded: StateFlow<Boolean> = _loaded.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()
  /** Widgets with a refresh or delete on its way. */
  private val _busy = MutableStateFlow(emptySet<String>())
  val busy: StateFlow<Set<String>> = _busy.asStateFlow()

  init {
    host.observeEvents { envelope ->
      if (envelope.event != Events.WidgetsChanged.name) return@observeEvents
      envelope.decode(Events.WidgetsChanged)?.let {
        _widgets.value = it.widgets
        _loaded.value = true
      }
    }
  }

  fun clear() {
    _widgets.value = emptyList()
    _templates.value = emptyList()
    _loaded.value = false
    _error.value = null
    _busy.value = emptySet()
  }

  fun clearError() { _error.value = null }

  fun widget(id: String): CustomWidget? = _widgets.value.firstOrNull { it.id == id }

  /** Both lists; templates only once, since they never change for a host. */
  suspend fun refresh() {
    val backend = host.backend ?: return
    val askTemplates = _templates.value.isEmpty()
    val (listed, templates) = coroutineScope {
      val list = async { runCatching { backend.request(Methods.WidgetsList, MethodsTypes.WidgetsListParams()) } }
      val starts = async { if (askTemplates) runCatching { backend.request(Methods.WidgetsTemplates, MethodsTypes.WidgetsTemplatesParams()) }.getOrNull() else null }
      list.await() to starts.await()
    }
    listed.onSuccess {
      _widgets.value = it.widgets
      _loaded.value = true
      _error.value = null
    }.onFailure {
      if (HostStore.isCancellation(it)) return
      // An older host has no widgets at all: an empty list, not an error.
      if (HostStore.unsupportedMethod(it) != null) _loaded.value = true else _error.value = "Couldn't read widgets."
    }
    templates?.let { _templates.value = it.templates }
  }

  /** Runs its source now; the result lands through the event too. */
  suspend fun refreshWidget(id: String) = busyWith(id, "Couldn't refresh that widget") {
    val result = host.backend?.request(Methods.WidgetsRefresh, MethodsTypes.WidgetsRefreshParams(id)) ?: return@busyWith
    upsert(result.widget)
  }

  suspend fun delete(id: String) = busyWith(id, "Couldn't delete that widget") {
    val backend = host.backend ?: return@busyWith
    backend.request(Methods.WidgetsDelete, MethodsTypes.WidgetsDeleteParams(id))
    _widgets.update { list -> list.filter { it.id != id } }
  }

  /**
   * Opens the Assistant with the building prompt in its composer, not sent; the caller then shows the chat.
   * Null when the host couldn't.
   */
  suspend fun compose(intent: WidgetComposeIntent, templateId: String? = null, widgetId: String? = null): OpenedAssistant? {
    val backend = host.backend ?: return null
    return try {
      val opened = backend.request(Methods.WidgetsCompose, MethodsTypes.WidgetsComposeParams(host.assistantClient, intent, templateId, widgetId))
      host._assistant.value = opened
      host.loadAssistantChanges()
      opened
    } catch (e: Exception) {
      fail("Couldn't open the Assistant", e)
      null
    }
  }

  private fun upsert(widget: CustomWidget) {
    _widgets.update { list -> if (list.any { it.id == widget.id }) list.map { if (it.id == widget.id) widget else it } else list + widget }
  }

  private suspend fun busyWith(id: String, failure: String, body: suspend () -> Unit) {
    if (id in _busy.value) return
    _busy.update { it + id }
    try {
      body()
      _error.value = null
    } catch (e: Exception) {
      fail(failure, e)
    } finally {
      _busy.update { it - id }
    }
  }

  private fun fail(prefix: String, error: Throwable) {
    if (HostStore.isCancellation(error)) return
    _error.value = "$prefix: ${HostStore.describe(error)}"
    host.hooks.errorReported(error, "widgets")
  }
}
