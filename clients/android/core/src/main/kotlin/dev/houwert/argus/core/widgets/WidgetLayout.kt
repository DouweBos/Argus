package dev.houwert.argus.core.widgets

import dev.houwert.argus.kit.protocol.generated.CustomWidget
import dev.houwert.argus.kit.protocol.generated.WidgetRow
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.kit.protocol.generated.WidgetView
import kotlin.math.abs

/**
 * The rendering contract every custom widget renderer follows (the in-app one in `:ui`, Glance on the
 * Home Screen): which nodes a size shows, how many rows fit, how a sparkline scales, what the captions say.
 */
object WidgetLayout {
  const val DEFAULT_SPACING = 6.0
  /** Past an hour without a write from its computer, a widget dims, like the other widgets. */
  const val STALE_AFTER_MILLIS = 60 * 60 * 1000L

  /** A node with no `sizes` shows at every size. */
  fun visible(node: WidgetView, size: WidgetSize): Boolean = node.sizes?.contains(size) ?: true

  /** [node]'s children shown at [size]. */
  fun children(node: WidgetView, size: WidgetSize): List<WidgetView> = node.children.orEmpty().filter { visible(it, size) }

  /** Rows a list has room for at each size. */
  fun rowCap(size: WidgetSize): Int = when (size) {
    WidgetSize.small -> 2
    WidgetSize.medium -> 3
    else -> 8
  }

  /** A list's rows cut to its own limit and the size's room. */
  fun rows(node: WidgetView, size: WidgetSize): List<WidgetRow> {
    val limit = node.limit?.toInt()?.takeIf { it > 0 } ?: Int.MAX_VALUE
    return node.rows.orEmpty().take(minOf(limit, rowCap(size)))
  }

  /** Each point scaled to 0..1 between the series' min and max; a flat series sits in the middle. */
  fun sparkline(points: List<Double>): List<Double> {
    if (points.isEmpty()) return emptyList()
    val min = points.min()
    val max = points.max()
    val span = max - min
    return if (span <= 0.0) points.map { 0.5 } else points.map { (it - min) / span }
  }

  /** A progress fraction clamped to 0..1. */
  fun fraction(node: WidgetView): Float = (node.fraction ?: 0.0).coerceIn(0.0, 1.0).toFloat()

  /** The size a widget shows at when it can't take [wanted]: the nearest one it has. */
  fun fit(wanted: WidgetSize, sizes: List<WidgetSize>): WidgetSize {
    if (sizes.isEmpty() || wanted in sizes) return wanted
    val order = WidgetSize.entries
    return sizes.minBy { abs(order.indexOf(it) - order.indexOf(wanted)) }
  }

  /** "in 3 days", "in 5 hours", "in 12 min"; "Now" once the date has passed. */
  fun countdown(date: Long, now: Long): String = countdownValue(date, now).let { if (date - now <= 0) it else "in $it" }

  /** The time left alone, for beside a label like "ships in": "3 days", "5 hours", "12 min", "Now". */
  fun countdownValue(date: Long, now: Long): String {
    val left = date - now
    if (left <= 0) return "Now"
    val minutes = left / 60_000
    val hours = minutes / 60
    val days = hours / 24
    return when {
      days >= 2 -> "$days days"
      days == 1L -> "1 day"
      hours >= 2 -> "$hours hours"
      hours == 1L -> "1 hour"
      minutes >= 1 -> "$minutes min"
      else -> "under a minute"
    }
  }

  /** "5m ago", "2h ago", "3d ago"; "just now" under a minute. */
  fun ago(at: Long, now: Long): String {
    val minutes = (now - at).coerceAtLeast(0) / 60_000
    return when {
      minutes < 1 -> "just now"
      minutes < 60 -> "${minutes}m ago"
      minutes < 60 * 24 -> "${minutes / 60}h ago"
      else -> "${minutes / (60 * 24)}d ago"
    }
  }

  /** A Widgets row's caption: when it refreshed, that it is refreshing, or that it couldn't. */
  fun caption(widget: CustomWidget, now: Long): Caption {
    val at = widget.refreshedAt?.toLong()
    return when (widget.status) {
      WidgetStatus.refreshing -> Caption("Refreshing", warning = false)
      WidgetStatus.failed -> Caption("Couldn't refresh" + (at?.let { " · " + ago(it, now) } ?: ""), warning = true)
      WidgetStatus.needsApproval -> Caption("Waiting for approval in the chat", warning = true)
      else -> Caption(at?.let { "Updated " + ago(it, now) } ?: "Not refreshed yet", warning = false)
    }
  }

  data class Caption(val text: String, val warning: Boolean)

  /** What a widget with no values yet shows in their place. */
  fun placeholder(status: WidgetStatus): String =
    if (status == WidgetStatus.needsApproval) "Waiting for approval in the chat" else "Not refreshed yet"

  /** A failed refresh keeps the last values and adds a small warning dot. */
  fun showsWarning(status: WidgetStatus): Boolean = status == WidgetStatus.failed

  fun isStale(updatedAt: Long?, now: Long): Boolean = updatedAt != null && now - updatedAt > STALE_AFTER_MILLIS
}
