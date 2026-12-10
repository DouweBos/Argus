import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Reply, runner switch and mute")
struct ChatFeaturesTests {
  private static let session =
    #"{"id":"s1","repo_root":"/repo","kind":"worktree","branch":"main","status":"ready","notifications_muted":false}"#

  private func attached() async -> (HostStore, FakeBackend) {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    return (store, backend)
  }

  @Test("Reply quotes the message's words for that agent's composer only")
  func reply() {
    let store = HostStore()
    let message = RemoteMessage(id: "m1", role: .assistant, textBlocks: ["  Use a mutex.  ", "Or an actor."])
    #expect(HostStore.canReply(to: message))
    #expect(!HostStore.canReply(to: RemoteMessage(id: "m2", role: .assistant, textBlocks: [" "])))
    #expect(!HostStore.canReply(to: RemoteMessage(id: "optimistic-1", role: .user, textBlocks: ["hi"])))

    store.reply(to: message, agentId: "a1")
    #expect(store.replyQuote(agentId: "a1") == RemoteMessageQuote(messageId: "m1", role: .assistant, text: "Use a mutex.\n\nOr an actor."))
    #expect(store.replyQuote(agentId: "a2") == nil)
    store.clearReplyQuote(except: "a1")
    #expect(store.replyQuote(agentId: "a1") != nil)
    store.clearReplyQuote(except: "a2")
    #expect(store.replyQuote == nil)
  }

  @Test("a send and a queue add carry the quote; the sending bubble shows it")
  func sendsQuote() async throws {
    let (store, backend) = await attached()
    backend.hold(.agentsSend)
    let quote = RemoteMessageQuote(messageId: "m1", role: .assistant, text: "Use a mutex.")
    let sending = Task { await store.sendMessage(agentId: "a1", message: "why?", quote: quote) }
    #expect(await eventually { store.optimisticByAgent["a1"]?.first?.quote == quote })
    backend.release(.agentsSend)
    await sending.value
    let sent = try #require(backend.params(.agentsSend)?["quote"] as? [String: Any])
    #expect(sent["message_id"] as? String == "m1")
    #expect(sent["text"] as? String == "Use a mutex.")

    await store.queueMessage(agentId: "a1", message: "later", images: [], displayText: "later", quote: quote)
    let queued = try #require(backend.params(.agentsQueueAdd)?["quote"] as? [String: Any])
    #expect(queued["message_id"] as? String == "m1")

    await store.sendMessage(agentId: "a1", message: "plain")
    #expect(backend.params(.agentsSend)?["quote"] == nil)
  }

  @Test("a failed reply keeps its quote for the retry")
  func failedKeepsQuote() async {
    let (store, backend) = await attached()
    backend.fail(.agentsSend)
    let quote = RemoteMessageQuote(messageId: "m1", role: .user, text: "earlier")
    await store.sendMessage(agentId: "a1", message: "again", quote: quote)
    #expect(store.failedByAgent["a1"]?.first?.quote == quote)
  }

  @Test("switching runner sends the runner and model and says whether it waits")
  func switchRunner() async throws {
    let (store, backend) = await attached()
    backend.reply(.agentsSwitchRunner, #"{"deferred":true}"#)
    let deferred = try await store.switchRunner(agentId: "a1", runnerId: "codex", model: nil)
    #expect(deferred)
    let params = try #require(backend.params(.agentsSwitchRunner))
    #expect(params["agent_id"] as? String == "a1")
    #expect(params["runner_id"] as? String == "codex")
    #expect(params["model"] == nil)

    backend.fail(.agentsSwitchRunner)
    await #expect(throws: (any Error).self) {
      try await store.switchRunner(agentId: "a1", runnerId: "codex", model: "gpt-5.5")
    }
  }

  @Test("muting a session shows at once and goes back if the host refuses")
  func muteSession() async throws {
    let (store, backend) = await attached()
    backend.reply(.sessionsList, #"{"sessions":[\#(Self.session)]}"#)
    await store.loadSessions(repoRoot: "/repo")
    let session = try #require(store.sessionsByRepo["/repo"]?.first)
    #expect(session.notificationsMuted == false)

    backend.reply(.sessionsSetMuted, #"{"accepted":true}"#)
    await store.setSessionMuted(session, muted: true)
    let params = try #require(backend.params(.sessionsSetMuted))
    #expect(params["session_id"] as? String == "s1")
    #expect(params["muted"] as? Bool == true)
    #expect(store.sessionsByRepo["/repo"]?.first?.notificationsMuted == true)

    backend.fail(.sessionsSetMuted)
    await store.setSessionMuted(try #require(store.sessionsByRepo["/repo"]?.first), muted: false)
    #expect(store.sessionsByRepo["/repo"]?.first?.notificationsMuted == true)
  }

  @Test("an older computer that sends no mute state is never asked")
  func olderHost() async throws {
    let (store, backend) = await attached()
    backend.reply(.sessionsList, #"{"sessions":[{"id":"s1","repo_root":"/repo","kind":"worktree","branch":"main","status":"ready"}]}"#)
    await store.loadSessions(repoRoot: "/repo")
    await store.setSessionMuted(try #require(store.sessionsByRepo["/repo"]?.first), muted: true)
    #expect(backend.params(.sessionsSetMuted) == nil)
  }

  @Test("muting a project sends its root and keeps the host's answer")
  func muteProject() async throws {
    let (store, backend) = await attached()
    backend.reply(.projectsList, #"{"projects":[{"repo_root":"/r","name":"r","notifications_muted":false}]}"#)
    await store.refreshProjects()

    backend.reply(.projectsSetMuted, #"{"accepted":true}"#)
    backend.reply(.projectsList, #"{"projects":[{"repo_root":"/r","name":"r","notifications_muted":true}]}"#)
    await store.setProjectMuted(repoRoot: "/r", muted: true)
    let params = try #require(backend.params(.projectsSetMuted))
    #expect(params["repo_root"] as? String == "/r")
    #expect(params["muted"] as? Bool == true)
    #expect(store.projects.first?.notificationsMuted == true)
  }
}
