import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

/// Images an agent shows in its own message by path.
@MainActor
@Suite("ChatImageCache local images")
struct AgentImageCacheTests {
  /// A file on the computer that can change, as `agents.local_image` serves it.
  actor Disk {
    var files: [String: (data: Data, version: String)] = [:]
    var calls: [(path: String, offset: Int, version: String?)] = []
    var failNext = 0
    func put(_ path: String, _ data: Data, version: String) { files[path] = (data, version) }
    func remove(_ path: String) { files[path] = nil }
    func fail(times: Int) { failNext = times }

    func serve(_ path: String, offset: Int, held: String?, chunkSize: Int) throws -> ArgusProtocol.LocalImageChunk {
      calls.append((path, offset, held))
      if failNext > 0 {
        failNext -= 1
        throw Transport.TransportError.timedOut
      }
      guard let file = files[path] else {
        throw Transport.TransportError.gateway(GatewayErrorPayload(code: "not_found", message: "Image not available: missing"))
      }
      if offset == 0, held == file.version {
        return .init(data: "", mediaType: "image/png", bytes: file.data.count, offset: 0, version: file.version, unchanged: true)
      }
      if offset > 0, let held, held != file.version {
        throw Transport.TransportError.gateway(GatewayErrorPayload(code: "not_found", message: "Image not available: changed"))
      }
      let end = min(file.data.count, offset + chunkSize)
      return .init(
        data: file.data[offset..<end].base64EncodedString(), mediaType: "image/png", bytes: file.data.count,
        offset: offset, version: file.version)
    }
  }

  static func cache(_ disk: Disk, chunkSize: Int = 4 * 1024 * 1024) -> ChatImageCache {
    let cache = ChatImageCache(
      fetcher: ChatImageCache.Fetcher(
        chunk: { _, _, _ in throw Transport.TransportError.notReady },
        byId: { _, _ in throw Transport.TransportError.notReady },
        local: { _, path, offset, version in
          try await disk.serve(path, offset: offset, held: version, chunkSize: chunkSize)
        }))
    cache.revalidateInterval = 0
    return cache
  }

  let path = "/work/slot-01/shot.png"

  @Test("an image is fetched in pieces and shown")
  func loadsInPieces() async {
    let disk = Disk()
    let png = ChatImageCacheTests.png(64)
    await disk.put(path, png, version: "1-\(png.count)")
    let cache = Self.cache(disk, chunkSize: 100)
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == png)
    #expect(cache.localImageSize(agentKey: "a1", path: path) == CGSize(width: 64, height: 64))
    let offsets = await disk.calls.map(\.offset)
    #expect(offsets == Array(stride(from: 0, to: png.count, by: 100)))
    // The pieces after the first carry the version, so a file changing mid-transfer is refused.
    #expect(await disk.calls.dropFirst().allSatisfy { $0.version == "1-\(png.count)" })
  }

  @Test("a path the computer refuses shows as not available, with no failure counted")
  func refusalIsUnavailable() async {
    let disk = Disk()
    var failures: [ChatImageCache.Failure] = []
    let cache = Self.cache(disk)
    cache.onFailure = { failures.append($0) }
    await cache.loadLocal(agentKey: "a1", path: "/etc/passwd.png")
    #expect(cache.localEntry(agentKey: "a1", path: "/etc/passwd.png").state == .unavailable)
    #expect(failures.isEmpty)
    // No Retry: asking again while it's unavailable and just checked does nothing new.
    cache.revalidateInterval = 60
    await cache.loadLocal(agentKey: "a1", path: "/etc/passwd.png")
    #expect(await disk.calls.count == 1)
  }

  @Test("a timeout fails with Retry and is counted as an agent message's image")
  func timeoutFails() async {
    let disk = Disk()
    let png = ChatImageCacheTests.png(8)
    await disk.put(path, png, version: "1")
    await disk.fail(times: 1)
    var failures: [ChatImageCache.Failure] = []
    let cache = Self.cache(disk)
    cache.onFailure = { failures.append($0) }
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localEntry(agentKey: "a1", path: path).state == .failed)
    #expect(failures == [.init(reason: .timeout, source: .agentMessage, retry: false, bytes: nil)])
    await cache.loadLocal(agentKey: "a1", path: path, retry: true)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == png)
  }

  @Test("a file that changed shows as it is now when shown again")
  func changedFileShowsNewBytes() async {
    let disk = Disk()
    let before = ChatImageCacheTests.png(8, seed: 1)
    let after = ChatImageCacheTests.png(16, seed: 2)
    await disk.put(path, before, version: "1")
    let cache = Self.cache(disk)
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == before)

    await disk.put(path, after, version: "2")
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == after)
    #expect(await disk.calls.last?.version == "1")

    // Deleted since: not available any more.
    await disk.remove(path)
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localEntry(agentKey: "a1", path: path).state == .unavailable)
  }

  @Test("an unchanged file keeps its image without fetching the bytes again")
  func unchangedKeepsImage() async {
    let disk = Disk()
    let png = ChatImageCacheTests.png(8)
    await disk.put(path, png, version: "1")
    let cache = Self.cache(disk, chunkSize: 64)
    await cache.loadLocal(agentKey: "a1", path: path)
    let fetched = await disk.calls.count
    cache.requestLocal(agentKey: "a1", path: path)
    // Still showing while it checks.
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == png)
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(await disk.calls.count == fetched + 1)
    #expect(await disk.calls.last?.offset == 0)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == png)
  }

  @Test("a file that changes mid-transfer is fetched again from the start")
  func changedMidTransfer() async {
    let disk = Disk()
    let before = ChatImageCacheTests.png(32, seed: 1)
    let after = ChatImageCacheTests.png(32, seed: 3)
    await disk.put(path, before, version: "1")
    let cache = ChatImageCache(
      fetcher: ChatImageCache.Fetcher(
        chunk: { _, _, _ in throw Transport.TransportError.notReady },
        byId: { _, _ in throw Transport.TransportError.notReady },
        local: { _, path, offset, version in
          let chunk = try await disk.serve(path, offset: offset, held: version, chunkSize: 50)
          if offset == 0, version == nil, chunk.version == "1" { await disk.put(path, after, version: "2") }
          return chunk
        }))
    await cache.loadLocal(agentKey: "a1", path: path)
    #expect(cache.localImage(agentKey: "a1", path: path)?.data == after)
  }

  @Test("the viewer reaches a local image by its id")
  func viewerIds() async {
    let disk = Disk()
    let png = ChatImageCacheTests.png(8)
    await disk.put(path, png, version: "1")
    let cache = Self.cache(disk)
    let id = ChatImageCache.localImageId(path: path)
    #expect(ChatImageCache.localPath(imageId: id) == path)
    await cache.load(agentKey: "a1", imageId: id)
    #expect(cache.image(agentKey: "a1", imageId: id)?.data == png)
  }
}
