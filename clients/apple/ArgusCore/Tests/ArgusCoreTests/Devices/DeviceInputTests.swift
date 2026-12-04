import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Device input")
struct DeviceInputTests {
  private func attached() async -> (HostStore, RecordingBackend) {
    let backend = RecordingBackend()
    backend.reply("state_hydrate", #"{"projects":[],"sessions":[],"agents":[]}"#)
    let store = HostStore()
    await store.attach(backend)
    return (store, backend)
  }

  private func types(_ backend: RecordingBackend) -> [Int] {
    backend.calls("devices.touch").compactMap {
      if case .object(let fields) = $0.params, case .number(let type) = fields["event_type"] {
        return Int(type)
      }
      return nil
    }
  }

  @Test("a tap reaches the host down first, and waiting drag samples collapse to the latest")
  func ordered() async throws {
    let (store, backend) = await attached()
    store.deviceTouch(deviceId: "d", platform: .ios, x: 0.1, y: 0.1, eventType: 0)
    for step in 1...5 {
      store.deviceTouch(deviceId: "d", platform: .ios, x: 0.1 * Double(step), y: 0.1, eventType: 1)
    }
    store.deviceTouch(deviceId: "d", platform: .ios, x: 0.5, y: 0.1, eventType: 2)
    store.deviceKeyboard(deviceId: "d", platform: .ios, keyCode: 4, modifiers: 0, isDown: true)

    #expect(await eventually { backend.calls("devices.keyboard").count == 1 })
    #expect(types(backend) == [0, 1, 2])
    let names = backend.calls.map(\.name).filter { $0.hasPrefix("devices.") }
    #expect(names.last == "devices.keyboard")
  }
}

@MainActor
@Suite("Device text")
struct DeviceTextTests {
  private func texts(_ backend: RecordingBackend) -> [String] {
    backend.calls("devices.text").compactMap {
      if case .object(let fields) = $0.params, case .string(let text) = fields["text"] { return text }
      return nil
    }
  }

  @Test("text typed while earlier text waits joins it, but never jumps a key queued between")
  func coalesces() async throws {
    let backend = RecordingBackend()
    backend.reply("state_hydrate", #"{"projects":[],"sessions":[],"agents":[]}"#)
    let store = HostStore()
    await store.attach(backend)
    store.deviceText(deviceId: "d", platform: .ios, text: "a")
    store.deviceText(deviceId: "d", platform: .ios, text: "ü")
    store.deviceText(deviceId: "d", platform: .ios, text: "ß")
    store.deviceKeyboard(deviceId: "d", platform: .ios, keyCode: 51, modifiers: 0, isDown: true)
    store.deviceText(deviceId: "d", platform: .ios, text: "日")

    #expect(await eventually { self.texts(backend).count == 2 })
    let names = backend.calls.map(\.name).filter { $0.hasPrefix("devices.") }
    #expect(names == ["devices.text", "devices.keyboard", "devices.text"])
    #expect(texts(backend).last == "日")
    #expect(texts(backend).joined() == "aüß日")
  }
}
