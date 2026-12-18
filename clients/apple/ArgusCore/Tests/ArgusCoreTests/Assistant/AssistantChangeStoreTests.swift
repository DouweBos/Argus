import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Assistant change list")
struct AssistantChangeStoreTests {
  @Test("a card outside the assistant's chat loads its change once")
  func ensureLoadsOnce() async throws {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    backend.reply(
      command: "assistant.changes",
      #"{"changes":[{"id":"c1","kind":"setting","action":"update","scope":"project","repo_root":"/r","subject":null,"deltas":[],"undoable":true,"undone":false,"at":1}]}"#)

    await store.ensureAssistantChange(id: "c1")
    #expect(store.assistantChanges["c1"]?.undoable == true)
    await store.ensureAssistantChange(id: "c1")
    await store.ensureAssistantChange(id: "gone")
    await store.ensureAssistantChange(id: "gone")
    #expect(backend.requested.filter { $0 == "assistant.changes" }.count == 2)
  }
}
