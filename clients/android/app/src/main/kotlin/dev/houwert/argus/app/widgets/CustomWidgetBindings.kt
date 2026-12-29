package dev.houwert.argus.app.widgets

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Which custom widget each placed Argus Custom shows, by its app widget id; machine-local, like the snapshot. */
object CustomWidgetBindings {
  data class Binding(val hostId: String, val widgetId: String)

  private const val FILE = "argus.widgets.custom"
  private var changes: MutableStateFlow<Map<Int, Binding>>? = null

  fun load(context: Context): Map<Int, Binding> =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).all.mapNotNull { (key, value) ->
      val id = key.toIntOrNull() ?: return@mapNotNull null
      val (host, widget) = (value as? String)?.split('\n')?.takeIf { it.size == 2 } ?: return@mapNotNull null
      id to Binding(host, widget)
    }.toMap()

  @Synchronized
  fun flow(context: Context): StateFlow<Map<Int, Binding>> = changes ?: MutableStateFlow(load(context)).also { changes = it }

  @Synchronized
  fun bind(context: Context, appWidgetId: Int, binding: Binding) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(appWidgetId.toString(), "${binding.hostId}\n${binding.widgetId}").commit()
    changes?.value = load(context)
  }

  @Synchronized
  fun remove(context: Context, appWidgetId: Int) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().remove(appWidgetId.toString()).apply()
    changes?.value = load(context)
  }
}
