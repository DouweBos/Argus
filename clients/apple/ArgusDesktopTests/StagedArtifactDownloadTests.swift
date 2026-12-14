import ArgusCore
import ArgusKit
import Foundation
import GroveKit
import Testing

@testable import Argus

struct StagedArtifactDownloadTests {
  private let chunk = ArgusCIHost.chunkBytes

  private func destination() throws -> URL {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder.appendingPathComponent("coverage.zip")
  }

  private func host(_ backend: StagingBackend) -> ArgusCIHost {
    ArgusCIHost(repoRoot: "/repo", backend: backend, hostId: nil)
  }

  @Test func pullsEveryChunkInOrderThenReleases() async throws {
    let bytes = Data((0..<(chunk * 2 + 1234)).map { UInt8($0 % 251) })
    let backend = StagingBackend(bytes: bytes)
    let file = try destination()

    try await host(backend).downloadArtifact(id: 7, to: file)

    #expect(try Data(contentsOf: file) == bytes)
    #expect(backend.staged == [7])
    #expect(backend.reads == [0, chunk, chunk * 2])
    #expect(backend.released == ["tok"])
    #expect(try FileManager.default.contentsOfDirectory(atPath: file.deletingLastPathComponent().path) == ["coverage.zip"])
  }

  @Test func releasesAndLeavesNothingWhenAReadFails() async throws {
    let backend = StagingBackend(bytes: Data(count: chunk + 10), failAt: chunk)
    let file = try destination()

    await #expect(throws: HostingError.self) { try await host(backend).downloadArtifact(id: 7, to: file) }

    #expect(backend.released == ["tok"])
    #expect(try FileManager.default.contentsOfDirectory(atPath: file.deletingLastPathComponent().path).isEmpty)
  }

  @Test func releasesWhenCancelled() async throws {
    let backend = StagingBackend(bytes: Data(count: chunk + 10), cancelAt: chunk)
    let file = try destination()

    await #expect(throws: CancellationError.self) { try await host(backend).downloadArtifact(id: 7, to: file) }

    #expect(backend.released == ["tok"])
    #expect(!FileManager.default.fileExists(atPath: file.path))
  }

  @Test func refusesAShortFile() async throws {
    let backend = StagingBackend(bytes: Data(count: 100), claimedSize: 200)
    let file = try destination()

    await #expect(throws: HostingError.self) { try await host(backend).downloadArtifact(id: 7, to: file) }

    #expect(backend.released == ["tok"])
    #expect(!FileManager.default.fileExists(atPath: file.path))
  }
}

/// A host with one staged zip, answering the `ci_*` staging commands from memory.
private final class StagingBackend: HostBackend, @unchecked Sendable {
  struct Refused: Error {}

  let kind = HostBackendKind.local
  private let bytes: Data
  private let claimedSize: Int?
  private let failAt: Int?
  private let cancelAt: Int?
  private let lock = NSLock()
  private var log: (staged: [Int], reads: [Int], released: [String]) = ([], [], [])

  init(bytes: Data, claimedSize: Int? = nil, failAt: Int? = nil, cancelAt: Int? = nil) {
    self.bytes = bytes
    self.claimedSize = claimedSize
    self.failAt = failAt
    self.cancelAt = cancelAt
  }

  var staged: [Int] { lock.withLock { log.staged } }
  var reads: [Int] { lock.withLock { log.reads } }
  var released: [String] { lock.withLock { log.released } }

  func events() async -> AsyncStream<HostEvent> { AsyncStream { $0.finish() } }

  func request<Params: Encodable & Sendable, Result: Decodable & Sendable>(
    _ method: RemoteMethod, _ params: Params, as: Result.Type
  ) async throws -> Result {
    throw Refused()
  }

  func request<C: RemoteCommand>(_ command: C.Type, _ params: C.Params) async throws -> C.Result {
    let sent = try JSONSerialization.jsonObject(with: ProtocolCodec.encoder.encode(params)) as? [String: Any] ?? [:]
    let reply: Any
    switch C.name {
    case "ci_stage_artifact":
      lock.withLock { log.staged.append(sent["artifactId"] as? Int ?? -1) }
      reply = ["token": "tok", "size": claimedSize ?? bytes.count]
    case "ci_read_staged_artifact":
      let offset = sent["offset"] as? Int ?? 0
      let length = sent["length"] as? Int ?? 0
      lock.withLock { log.reads.append(offset) }
      if offset == failAt { throw Refused() }
      if offset == cancelAt { throw CancellationError() }
      let end = min(offset + length, bytes.count)
      reply = ["data": bytes.subdata(in: offset..<end).base64EncodedString(), "eof": end >= bytes.count]
    case "ci_release_staged_artifact":
      lock.withLock { log.released.append(sent["token"] as? String ?? "") }
      reply = NSNull()
    default:
      throw Refused()
    }
    let json = try JSONSerialization.data(withJSONObject: reply, options: .fragmentsAllowed)
    return try ProtocolCodec.decoder.decode(C.Result.self, from: json)
  }

  func subscribe(agentId: String, on: Bool) async {}

  func disconnect() async {}
}
