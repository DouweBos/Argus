package dev.houwert.argus.core.devices

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Sends device input one request at a time, in order. A coroutine per event let
 * a tap's up overtake its down, which the device read as a long press.
 */
class DeviceInputQueue(private val scope: CoroutineScope) {
  /** [coalesceKey] marks a drag sample: one still waiting is replaced by the next. */
  class Item(val coalesceKey: String? = null, val send: suspend () -> Unit)

  private val pending = ArrayDeque<Item>()
  private var draining = false

  /** Text waiting its turn; while the last item is text for the same key, more typing joins it. */
  private val waitingText = mutableMapOf<Long, String>()
  private var tailText: Pair<Long, String>? = null
  private var nextTextId = 0L

  /** Text joins text for [key] still at the back of the line, so nothing queued after it (a Backspace) is overtaken. */
  fun enqueueText(text: String, key: String, send: suspend (String) -> Unit) {
    val tail = tailText
    if (tail != null && tail.second == key) {
      val waiting = waitingText[tail.first]
      if (waiting != null) {
        waitingText[tail.first] = waiting + text
        return
      }
    }
    val id = ++nextTextId
    waitingText[id] = text
    enqueue(Item { waitingText.remove(id)?.let { send(it) } })
    tailText = id to key
  }

  fun enqueue(item: Item) {
    tailText = null
    val last = pending.lastOrNull()
    if (item.coalesceKey != null && last?.coalesceKey == item.coalesceKey) pending[pending.size - 1] = item
    else pending.addLast(item)
    if (draining) return
    draining = true
    scope.launch {
      try {
        while (pending.isNotEmpty()) pending.removeFirst().send()
      } finally {
        draining = false
      }
    }
  }
}
