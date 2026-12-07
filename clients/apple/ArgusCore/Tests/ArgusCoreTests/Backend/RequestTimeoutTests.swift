import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

/// A caller's timeout reaches the socket through every backend layer.
@Suite("Per-request timeouts")
struct RequestTimeoutTests {
  private func ready(_ backend: some HostBackend) async {
    for await event in await backend.events() {
      if case .state(.ready) = event { return }
    }
  }

  private func timesOut(_ call: () async throws -> Void) async -> Bool {
    do {
      try await call()
      return false
    } catch Transport.TransportError.timedOut {
      return true
    } catch {
      return false
    }
  }

  @Test("the local backend gives up at the caller's timeout")
  func localBackend() async throws {
    let host = try SlowHost(delay: .seconds(5))
    defer { host.stop() }
    let backend = LocalBackend(socketPath: host.path)
    await ready(backend)
    let start = ContinuousClock.now
    #expect(
      await timesOut {
        _ = try await backend.request(
          ArgusProtocol.Commands.StateHydrate.self, EmptyParams(), timeout: .milliseconds(200))
      })
    #expect(ContinuousClock.now - start < .seconds(3))
    await backend.disconnect()
  }

  @Test("the router passes a timeout on, merged or not")
  func router() async throws {
    let host = try SlowHost(delay: .seconds(5))
    defer { host.stop() }
    let router = HostRouter(local: LocalBackend(socketPath: host.path))
    await ready(router)
    let start = ContinuousClock.now
    #expect(
      await timesOut {
        _ = try await router.request(
          ArgusProtocol.Commands.StateHydrate.self, EmptyParams(), timeout: .milliseconds(200))
      })
    #expect(
      await timesOut {
        _ = try await router.request(
          .sessionsGitStatus, EmptyParams(), as: JSONValue.self, timeout: .milliseconds(200))
      })
    #expect(ContinuousClock.now - start < .seconds(3))
    await router.disconnect()
  }

  @Test("a long timeout outlasts a slow answer")
  func longTimeout() async throws {
    let host = try SlowHost(delay: .milliseconds(600))
    defer { host.stop() }
    let backend = LocalBackend(socketPath: host.path)
    await ready(backend)
    let result = try await backend.request(
      .agentsList, EmptyParams(), as: JSONValue.self, timeout: .seconds(10))
    #expect(result == .string("done"))
    await backend.disconnect()
  }

  @Test("the offline wrapper hands the timeout to the live backend")
  func savingBackend() async throws {
    let live = TimeoutRecorder()
    let saved = SavedAnswers(
      files: SealedFiles(
        directory: FileManager.default.temporaryDirectory.appendingPathComponent("timeouts-\(UUID().uuidString)"),
        key: Data(repeating: 7, count: 32)))
    let backend = SavingBackend(live: live, saved: saved)
    _ = try await backend.request(.agentsList, EmptyParams(), as: JSONValue.self, timeout: .seconds(600))
    _ = try await backend.request(.permissionRespond, EmptyParams(), as: JSONValue.self, timeout: .seconds(90))
    _ = try await backend.request(.agentsList, EmptyParams(), as: JSONValue.self)
    #expect(live.timeouts == [.seconds(600), .seconds(90), nil])
  }
}

private final class TimeoutRecorder: HostBackend, @unchecked Sendable {
  let kind = HostBackendKind.gateway
  private let lock = NSLock()
  private var log: [Duration?] = []
  var timeouts: [Duration?] { lock.withLock { log } }

  func events() async -> AsyncStream<HostEvent> { AsyncStream { $0.finish() } }

  func request<Params: Encodable & Sendable, Result: Decodable & Sendable>(
    _ method: RemoteMethod, _ params: Params, as: Result.Type
  ) async throws -> Result {
    try await request(method, params, as: Result.self, timeout: nil)
  }

  func request<C: RemoteCommand>(_ command: C.Type, _ params: C.Params) async throws -> C.Result {
    try await request(command, params, timeout: nil)
  }

  func request<Params: Encodable & Sendable, Result: Decodable & Sendable>(
    _ method: RemoteMethod, _ params: Params, as: Result.Type, timeout: Duration?
  ) async throws -> Result {
    lock.withLock { log.append(timeout) }
    return try ProtocolCodec.convert(.object([:]), to: Result.self)
  }

  func request<C: RemoteCommand>(_ command: C.Type, _ params: C.Params, timeout: Duration?)
    async throws -> C.Result
  {
    lock.withLock { log.append(timeout) }
    return try ProtocolCodec.convert(.object([:]), to: C.Result.self)
  }

  func subscribe(agentId: String, on: Bool) async {}
  func disconnect() async {}
}
