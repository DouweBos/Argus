import ArgusKit
import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers

@testable import ArgusCore

@MainActor
@Suite("ChatImageCache")
struct ChatImageCacheTests {
  actor Calls {
    var chunks: [(sha: String, agent: String, offset: Int)] = []
    var byId: [String] = []
    var failNext = 0
    func chunk(_ sha: String, _ agent: String, _ offset: Int) { chunks.append((sha, agent, offset)) }
    func id(_ imageId: String) { byId.append(imageId) }
    func shouldFail() -> Bool {
      guard failNext > 0 else { return false }
      failNext -= 1
      return true
    }
    func fail(times: Int) { failNext = times }
  }

  /// A solid PNG; `seed` changes its colour so each one hashes differently.
  static func png(_ side: Int, seed: Int = 0) -> Data {
    let context = CGContext(
      data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    for x in 0..<side {
      context.setFillColor(red: CGFloat((x * 7 + seed * 31) % 255) / 255, green: CGFloat(seed % 255) / 255, blue: 0.5, alpha: 1)
      context.fill(CGRect(x: x, y: 0, width: 1, height: side))
    }
    let out = NSMutableData()
    let destination = CGImageDestinationCreateWithData(out, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    CGImageDestinationFinalize(destination)
    return out as Data
  }

  static func ref(_ data: Data, id: String = "img-1") -> RemoteImageRef {
    RemoteImageRef(
      imageId: id, mediaType: "image/png", sha256: ChatImageCache.sha256(data), bytes: data.count,
      width: 10, height: 10)
  }

  /// Serves `blobs` by hash in `chunkSize` pieces, and `byId` the old way.
  static func fetcher(
    _ blobs: [Data], byId: [String: Data] = [:], chunkSize: Int = 4 * 1024 * 1024, calls: Calls
  ) -> ChatImageCache.Fetcher {
    let bySha = Dictionary(blobs.map { (ChatImageCache.sha256($0), $0) }, uniquingKeysWith: { a, _ in a })
    return ChatImageCache.Fetcher(
      chunk: { sha, agent, offset in
        await calls.chunk(sha, agent, offset)
        if await calls.shouldFail() { throw Transport.TransportError.timedOut }
        guard let blob = bySha[sha] else {
          throw Transport.TransportError.gateway(GatewayErrorPayload(code: "not_found", message: "no image"))
        }
        let end = min(blob.count, offset + chunkSize)
        return ArgusProtocol.ChatImageChunk(
          data: blob[offset..<end].base64EncodedString(), mediaType: "image/png", bytes: blob.count, offset: offset)
      },
      byId: { _, imageId in
        await calls.id(imageId)
        guard let blob = byId[imageId] else { throw Transport.TransportError.notReady }
        return RemoteImageData(data: blob.base64EncodedString(), mediaType: "image/png")
      })
  }

  static func tempDisk(limit: Int = 256 * 1024 * 1024) -> ChatImageDiskCache {
    ChatImageDiskCache(
      directory: FileManager.default.temporaryDirectory.appendingPathComponent("chat-images-\(UUID().uuidString)"),
      limit: limit)
  }

  @Test("the same screenshot in two chats is fetched once")
  func sameShaIsFetchedOnce() async {
    let calls = Calls()
    let blob = Self.png(8)
    let cache = ChatImageCache(fetcher: Self.fetcher([blob], calls: calls))
    let ref = Self.ref(blob)
    // Concurrent asks share one fetch.
    cache.request(ref, agentKey: "a1")
    cache.request(RemoteImageRef(imageId: "other", mediaType: "image/png", sha256: ref.sha256), agentKey: "a2")
    await cache.load(ref, agentKey: "a1")
    await cache.load(RemoteImageRef(imageId: "other", mediaType: "image/png", sha256: ref.sha256), agentKey: "a2")
    #expect(await calls.chunks.count == 1)
    #expect(cache.image(ref, agentKey: "a2")?.data == blob)
    #expect(cache.image(agentKey: "a2", imageId: "other")?.data == blob)
  }

  @Test("a fresh cache reads an image fetched before from disk")
  func diskSurvivesMemory() async {
    let calls = Calls()
    let blob = Self.png(8)
    let disk = Self.tempDisk()
    let first = ChatImageCache(fetcher: Self.fetcher([blob], calls: calls), disk: disk)
    await first.load(Self.ref(blob), agentKey: "a1")
    let second = ChatImageCache(fetcher: Self.fetcher([blob], calls: calls), disk: disk)
    await second.load(Self.ref(blob), agentKey: "a1")
    #expect(await calls.chunks.count == 1)
    #expect(second.image(Self.ref(blob), agentKey: "a1")?.data == blob)
  }

  @Test("past its memory limit the least recently used image is dropped, and stays on disk")
  func evictsLeastRecentlyUsed() async {
    let calls = Calls()
    let (a, b, c) = (Self.png(16, seed: 1), Self.png(16, seed: 2), Self.png(16, seed: 3))
    let disk = Self.tempDisk()
    let cache = ChatImageCache(
      fetcher: Self.fetcher([a, b, c], calls: calls), disk: disk, memoryLimit: a.count + b.count + c.count / 2)
    let (refA, refB, refC) = (Self.ref(a, id: "a"), Self.ref(b, id: "b"), Self.ref(c, id: "c"))
    await cache.load(refA, agentKey: "x")
    await cache.load(refB, agentKey: "x")
    // Shown again: now the most recent.
    cache.request(refA, agentKey: "x")
    await cache.load(refC, agentKey: "x")

    #expect(cache.image(refA, agentKey: "x") != nil)
    #expect(cache.image(refB, agentKey: "x") == nil)
    #expect(cache.entry(refB, agentKey: "x").state == nil)
    #expect(cache.image(refC, agentKey: "x") != nil)
    #expect(cache.memoryBytes <= cache.memoryLimit)
    #expect(await disk.read(refB.sha256!) == b)

    // Shown again, it comes back from disk.
    await cache.load(refB, agentKey: "x")
    #expect(cache.image(refB, agentKey: "x")?.data == b)
    #expect(await calls.chunks.count == 3)
  }

  @Test("the disk cache drops its oldest files past its limit")
  func diskTrims() async throws {
    let disk = Self.tempDisk(limit: 100)
    let old = String(repeating: "a", count: 64)
    let new = String(repeating: "b", count: 64)
    await disk.write(old, Data(count: 60))
    try FileManager.default.setAttributes(
      [.modificationDate: Date(timeIntervalSinceNow: -60)],
      ofItemAtPath: disk.directory.appendingPathComponent(old).path)
    await disk.write(new, Data(count: 60))
    #expect(await disk.read(old) == nil)
    #expect(await disk.read(new)?.count == 60)
    #expect(await disk.size() == 60)
  }

  @Test("only a well-formed sha256 names a file")
  func rejectsBadHashes() async {
    let disk = Self.tempDisk()
    await disk.write("../../etc/passwd", Data([1]))
    #expect(await disk.read("../../etc/passwd") == nil)
    #expect(!ChatImageCache.isValidSha256(String(repeating: "A", count: 64)))
    #expect(!ChatImageCache.isValidSha256("abc"))
    #expect(ChatImageCache.isValidSha256(String(repeating: "0", count: 64)))
  }

  @Test("an image from a computer before refs is fetched by id")
  func fallsBackToImageId() async {
    let calls = Calls()
    let blob = Self.png(8)
    let cache = ChatImageCache(fetcher: Self.fetcher([], byId: ["old": blob], calls: calls))
    let ref = RemoteImageRef(imageId: "old", mediaType: "image/png")
    await cache.load(ref, agentKey: "a1")
    #expect(await calls.byId == ["old"])
    #expect(await calls.chunks.isEmpty)
    #expect(cache.image(agentKey: "a1", imageId: "old")?.data == blob)
    // A malformed hash is no hash.
    let bad = RemoteImageRef(imageId: "old", mediaType: "image/png", sha256: "../x")
    await cache.load(bad, agentKey: "a2")
    #expect(await calls.chunks.isEmpty)
  }

  @Test("an image larger than one chunk is put back together")
  func reassemblesChunks() async {
    let calls = Calls()
    let blob = Self.png(64, seed: 9)
    let cache = ChatImageCache(fetcher: Self.fetcher([blob], chunkSize: 100, calls: calls))
    await cache.load(Self.ref(blob), agentKey: "a1")
    #expect(cache.image(Self.ref(blob), agentKey: "a1")?.data == blob)
    #expect(await calls.chunks.map(\.offset) == Array(stride(from: 0, to: blob.count, by: 100)))
  }

  @Test("bytes that don't match their hash fail as undecodable")
  func rejectsWrongBytes() async {
    let calls = Calls()
    let blob = Self.png(8)
    var failures: [ChatImageCache.Failure] = []
    let cache = ChatImageCache(fetcher: Self.fetcher([blob], calls: calls))
    cache.onFailure = { failures.append($0) }
    let forged = RemoteImageRef(
      imageId: "x", mediaType: "image/png", sha256: ChatImageCache.sha256(blob), bytes: 2_000_000)
    let tampered = ChatImageCache.Fetcher(
      chunk: { _, _, offset in
        ArgusProtocol.ChatImageChunk(data: Data([1, 2, 3]).base64EncodedString(), mediaType: "image/png", bytes: 3, offset: offset)
      },
      byId: { _, _ in throw Transport.TransportError.notReady })
    cache.fetcher = tampered
    await cache.load(forged, agentKey: "a1")
    #expect(cache.entry(forged, agentKey: "a1").state == .failed)
    #expect(failures == [.init(reason: .decode, source: .chat, retry: false, bytes: 2_000_000)])
  }

  @Test("a failed image stays failed until Retry, which fetches it again")
  func failureThenRetry() async {
    let calls = Calls()
    await calls.fail(times: 1)
    let blob = Self.png(8)
    var failures: [ChatImageCache.Failure] = []
    let cache = ChatImageCache(fetcher: Self.fetcher([blob], calls: calls))
    cache.onFailure = { failures.append($0) }
    let ref = Self.ref(blob)

    await cache.load(ref, agentKey: "a1")
    #expect(cache.entry(ref, agentKey: "a1").state == .failed)
    #expect(failures == [.init(reason: .timeout, source: .chat, retry: false, bytes: blob.count)])

    // Appearing again doesn't refetch.
    await cache.load(ref, agentKey: "a1")
    #expect(await calls.chunks.count == 1)

    await cache.load(ref, agentKey: "a1", retry: true)
    #expect(cache.image(ref, agentKey: "a1")?.data == blob)
    #expect(await calls.chunks.count == 2)
  }

  @Test("the host's own refusals aren't counted again")
  func hostRefusalNotReported() async {
    let calls = Calls()
    var failures: [ChatImageCache.Failure] = []
    let cache = ChatImageCache(fetcher: Self.fetcher([], calls: calls))
    cache.onFailure = { failures.append($0) }
    let ref = RemoteImageRef(
      imageId: "gone", mediaType: "image/png", sha256: String(repeating: "c", count: 64))
    await cache.load(ref, agentKey: "a1")
    #expect(cache.entry(ref, agentKey: "a1").state == .failed)
    #expect(failures.isEmpty)
  }

  @Test("seeded attachments show without a fetch")
  func seededNeverFetched() async {
    let calls = Calls()
    let cache = ChatImageCache(fetcher: Self.fetcher([], calls: calls))
    let blob = Self.png(4)
    cache.seed(agentKey: "a1", imageId: "opt:img:0", image: .init(data: blob, mediaType: "image/png"))
    await cache.load(agentKey: "a1", imageId: "opt:img:0")
    #expect(cache.image(agentKey: "a1", imageId: "opt:img:0")?.data == blob)
    #expect(await calls.byId.isEmpty)
  }

  @Test("size buckets")
  func sizeBuckets() {
    #expect(ChatImageCache.sizeBucket(nil) == "unknown")
    #expect(ChatImageCache.sizeBucket(500_000) == "under_1mb")
    #expect(ChatImageCache.sizeBucket(3_000_000) == "1_5mb")
    #expect(ChatImageCache.sizeBucket(9_000_000) == "over_5mb")
  }
}
