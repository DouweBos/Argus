import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Renaming an agent")
struct RenameAgentTests {
  private func attached() async -> (HostStore, FakeBackend) {
    let store = HostStore()
    let backend = FakeBackend()
    backend.reply(
      .agentsStatus, #"{"agent":{"agent_id":"a-0","session_id":"s-1","status":"idle","title":"Old"}}"#)
    await store.attach(backend)
    await store.loadAgentStatus(agentId: "a-0")
    return (store, backend)
  }

  @Test("sends the trimmed name and shows it at once")
  func renames() async throws {
    let (store, backend) = await attached()
    backend.reply(.agentsSetTitle, #"{"accepted":true}"#)

    await store.renameAgent(agentId: "a-0", title: "  Fix login  ")

    let params = try #require(backend.params(.agentsSetTitle))
    #expect(params["agent_id"] as? String == "a-0")
    #expect(params["title"] as? String == "Fix login")
    #expect(store.statusByAgent["a-0"]?.title == "Fix login")
  }

  @Test("a name past the host's 80 characters keeps its start")
  func long() async throws {
    let (store, backend) = await attached()
    backend.reply(.agentsSetTitle, #"{"accepted":true}"#)

    await store.renameAgent(agentId: "a-0", title: String(repeating: "a", count: 100))

    let params = try #require(backend.params(.agentsSetTitle))
    #expect(params["title"] as? String == String(repeating: "a", count: 80))
  }

  @Test("a blank name asks nothing")
  func blank() async {
    let (store, backend) = await attached()

    await store.renameAgent(agentId: "a-0", title: "   ")

    #expect(backend.params(.agentsSetTitle) == nil)
    #expect(store.statusByAgent["a-0"]?.title == "Old")
  }

  @Test("a refused rename keeps the old name")
  func refused() async {
    let (store, backend) = await attached()
    backend.fail(.agentsSetTitle)

    await store.renameAgent(agentId: "a-0", title: "New")

    #expect(store.statusByAgent["a-0"]?.title == "Old")
  }
}
