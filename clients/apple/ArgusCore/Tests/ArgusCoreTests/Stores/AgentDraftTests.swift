import ArgusCore
import ArgusKit
import Foundation
import Testing

@Suite("Agent reply drafts")
struct AgentDraftTests {
  private typealias Patch = ArgusProtocol.EventsTypes.AgentDraftPayloadDraft

  private static func patch(_ id: String, _ offset: Int, _ text: String, kind: String = "text") -> Patch {
    Patch(id: id, kind: .init(rawValue: kind), offset: offset, text: text)
  }

  private static func apply(_ patches: [Patch?], to held: AgentReplyDraft? = nil) -> AgentReplyDraft? {
    patches.reduce(held) { HostStore.applying($1, to: $0) }
  }

  @Test("patches at the held length append")
  func appends() {
    let draft = Self.apply([Self.patch("b1", 0, "Hel"), Self.patch("b1", 3, "lo"), Self.patch("b1", 5, " there")])
    #expect(draft == AgentReplyDraft(id: "b1", kind: .text, text: "Hello there"))
  }

  @Test("an offset inside the held text replaces what follows it")
  func rewrites() {
    let draft = Self.apply([Self.patch("b1", 0, "Hello world"), Self.patch("b1", 6, "there")])
    #expect(draft?.text == "Hello there")
  }

  @Test("a new block at offset 0 replaces the held draft")
  func replacesOnNewId() {
    let draft = Self.apply([Self.patch("b1", 0, "Thinking it over", kind: "thinking"), Self.patch("b2", 0, "Done")])
    #expect(draft == AgentReplyDraft(id: "b2", kind: .text, text: "Done"))
  }

  @Test("a gap or another block's offset drops the draft")
  func gapsDrop() {
    #expect(Self.apply([Self.patch("b1", 0, "abc"), Self.patch("b1", 5, "x")]) == nil)
    #expect(Self.apply([Self.patch("b1", 0, "abc"), Self.patch("b2", 3, "x")]) == nil)
    #expect(Self.apply([Self.patch("b1", 4, "late")]) == nil)
  }

  @Test("null clears it")
  func nullClears() {
    #expect(Self.apply([Self.patch("b1", 0, "abc"), nil]) == nil)
  }

  @Test("offsets count UTF-16 code units, so emoji take two")
  func utf16Offsets() {
    // "👋" is two UTF-16 units; "é" composed is one.
    let first = Self.apply([Self.patch("b1", 0, "Hi 👋")])
    #expect(first?.text.utf16.count == 5)
    #expect(Self.apply([Self.patch("b1", 5, " café")], to: first)?.text == "Hi 👋 café")
    #expect(Self.apply([Self.patch("b1", 3, "🎉")], to: first)?.text == "Hi 🎉")
  }

  @Test("an unknown kind leaves the draft alone")
  func unknownKind() {
    let held = AgentReplyDraft(id: "b1", kind: .text, text: "abc")
    #expect(HostStore.applying(Self.patch("b9", 0, "?", kind: "image"), to: held) == held)
  }

  @Test("a landed assistant message is recognised by its opening")
  func landed() throws {
    let message = try ProtocolCodec.decoder.decode(
      RemoteMessage.self,
      from: Data(#"{"id":"m1","role":"assistant","text_blocks":["All done. The build passes."],"tool_calls":[]}"#.utf8))
    #expect(HostStore.draftLanded("All done. The", in: [message]))
    #expect(!HostStore.draftLanded("Something else", in: [message]))
    #expect(!HostStore.draftLanded("  ", in: [message]))
  }
}

@MainActor
@Suite("Agent reply drafts in the store")
struct AgentDraftStoreTests {
  private static func draft(_ id: String, _ offset: Int, _ text: String) -> String {
    #"{"agent_id":"a1","draft":{"id":"\#(id)","kind":"text","offset":\#(offset),"text":"\#(text)"}}"#
  }

  private func attached() async -> (HostStore, FakeBackend) {
    let store = HostStore()
    let backend = FakeBackend(kind: .gateway)
    await store.attach(backend)
    return (store, backend)
  }

  @Test("agent.draft events grow the agent's draft and null clears it")
  func events() async throws {
    let (store, backend) = await attached()
    try backend.emit("agent.draft", payload: Self.draft("b1", 0, "Hel"))
    try backend.emit("agent.draft", payload: Self.draft("b1", 3, "lo"))
    #expect(await eventually { store.draftsByAgent["a1"]?.text == "Hello" })
    #expect(store.messagesByAgent["a1"] == nil)

    try backend.emit("agent.draft", payload: #"{"agent_id":"a1","draft":null}"#)
    #expect(await eventually { store.draftsByAgent["a1"] == nil })
  }

  @Test("the agent leaving running clears its draft")
  func statusClears() async throws {
    let (store, backend) = await attached()
    try backend.emit("agent.draft", payload: Self.draft("b1", 0, "Working on it"))
    #expect(await eventually { store.draftsByAgent["a1"] != nil })
    try backend.emit("agent.status", payload: #"{"agent_id":"a1","session_id":"s1","status":"running"}"#)
    #expect(await eventually { store.statusByAgent["a1"]?.status == .running })
    #expect(store.draftsByAgent["a1"] != nil)
    try backend.emit("agent.status", payload: #"{"agent_id":"a1","session_id":"s1","status":"idle"}"#)
    #expect(await eventually { store.draftsByAgent["a1"] == nil })
  }

  @Test("interrupting clears the draft at once")
  func interruptClears() async throws {
    let (store, backend) = await attached()
    try backend.emit("agent.draft", payload: Self.draft("b1", 0, "Working on it"))
    #expect(await eventually { store.draftsByAgent["a1"] != nil })
    backend.reply(.agentsInterrupt, "{}")
    await store.interrupt(agentId: "a1")
    #expect(store.draftsByAgent["a1"] == nil)
  }
}
