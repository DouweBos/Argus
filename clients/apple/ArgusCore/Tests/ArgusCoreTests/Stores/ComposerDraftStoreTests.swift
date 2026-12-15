import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Shared composer drafts")
struct ComposerDraftStoreTests {
  private static let draft =
    #"{"draft":{"agent_id":"a1","text":"hi","text_rev":3,"updated_at":1,"images":[],"picked_elements":[]}}"#

  @Test("a text write carries the composer's origin and client, and answers the draft")
  func setText() async throws {
    let store = HostStore()
    let backend = RecordingBackend()
    await store.attach(backend)
    backend.reply("agents.draft_set_text", Self.draft)
    let draft = try await store.composerDraft(
      ComposerDraftRequest(agentId: "a1", action: .setText("hi"), origin: "o1", client: .mac))
    #expect(draft?.textRev == 3)
    let params = try #require(backend.calls("agents.draft_set_text").first?.params.objectValue)
    #expect(params["agent_id"]?.stringValue == "a1")
    #expect(params["text"]?.stringValue == "hi")
    #expect(params["origin"]?.stringValue == "o1")
    #expect(params["client"]?.stringValue == "mac")
  }

  @Test("an agent.composer_draft event and a reconnect reach the open composer")
  func eventsReachObservers() async throws {
    let store = HostStore()
    let backend = RecordingBackend()
    await store.attach(backend)
    let owner = NSObject()
    var heard: [String] = []
    store.observeComposerDrafts(owner: owner) { signal in
      switch signal {
      case .change(let change): heard.append("\(change.kind.rawValue):\(change.text ?? "")")
      case .reconnected: heard.append("reconnected")
      }
    }
    try backend.emit(
      "agent.composer_draft", agentId: "a1",
      payload: #"{"agent_id":"a1","kind":"text","origin":"x","updated_at":1,"text":"there","text_rev":2}"#)
    #expect(await eventually { heard == ["text:there"] })

    backend.emitState(.ready)
    backend.emitState(.connecting)
    backend.emitState(.ready)
    #expect(await eventually { heard.last == "reconnected" })
    _ = owner
  }
}
