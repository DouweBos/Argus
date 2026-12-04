import Foundation

/// Sends device input one request at a time, in the order it happened. A task
/// per event let a tap's up overtake its down, which the device read as a
/// finger held down: every click became a long press.
@MainActor
final class DeviceInputQueue {
  struct Item {
    /// Set on a drag sample: one still waiting is replaced by the next, so a
    /// slow link lags by a single sample instead of a growing backlog.
    var coalesceKey: String?
    var send: @MainActor () async -> Void
  }

  private var pending: [Item] = []
  private var draining = false
  /// Text waiting its turn, by item; the last item's when it is text, so more typing joins it.
  private var waitingText: [Int: String] = [:]
  private var tailText: (id: Int, key: String)?
  private var nextTextId = 0

  /// Text joins text for `key` still waiting at the back of the line; anything
  /// queued after it (a Backspace) starts a new item so nothing overtakes it.
  func enqueueText(_ text: String, key: String, send: @escaping @MainActor (String) async -> Void) {
    if let tail = tailText, tail.key == key, let waiting = waitingText[tail.id] {
      waitingText[tail.id] = waiting + text
      return
    }
    nextTextId += 1
    let id = nextTextId
    waitingText[id] = text
    enqueue(
      Item { [weak self] in
        guard let self, let text = self.waitingText.removeValue(forKey: id) else { return }
        await send(text)
      })
    tailText = (id, key)
  }

  func enqueue(_ item: Item) {
    tailText = nil
    if let key = item.coalesceKey, let last = pending.last, last.coalesceKey == key {
      pending[pending.count - 1] = item
    } else {
      pending.append(item)
    }
    guard !draining else { return }
    draining = true
    Task { await drain() }
  }

  private func drain() async {
    while !pending.isEmpty {
      let item = pending.removeFirst()
      await item.send()
    }
    draining = false
  }
}
