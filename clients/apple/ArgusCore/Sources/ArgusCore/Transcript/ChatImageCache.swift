import ArgusKit
import CryptoKit
import Foundation
import ImageIO
import Observation

/// Transcript images, fetched when a view asks and kept by sha256: a bounded
/// memory LRU over a bounded disk cache. Images from hosts without sha256 refs
/// are fetched by id and kept in memory only.
@MainActor
@Observable
public final class ChatImageCache {
  public struct Image: Equatable, Sendable {
    public let data: Data
    public let mediaType: String

    public init(data: Data, mediaType: String) {
      self.data = data
      self.mediaType = mediaType
    }
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Image)
    case failed
  }

  /// One image's state, observed on its own so a load redraws only its views.
  @MainActor
  @Observable
  public final class Entry {
    public internal(set) var state: State?
  }

  /// Why a fetch failed on this side of the connection; the host counts its own refusals.
  public enum FailureReason: String, Sendable {
    case timeout
    case connection
    case decode
  }

  public struct Failure: Equatable, Sendable {
    public let reason: FailureReason
    /// The fetch was a Retry.
    public let retry: Bool
    /// The image's size as the host gave it, if it did.
    public let bytes: Int?
  }

  /// How the bytes are reached: by hash in chunks, or the old way by id.
  public struct Fetcher: Sendable {
    public var chunk:
      @Sendable (_ sha256: String, _ agentKey: String, _ offset: Int) async throws
        -> ArgusProtocol.ChatImageChunk
    public var byId: @Sendable (_ agentKey: String, _ imageId: String) async throws -> RemoteImageData

    public init(
      chunk: @escaping @Sendable (String, String, Int) async throws -> ArgusProtocol.ChatImageChunk,
      byId: @escaping @Sendable (String, String) async throws -> RemoteImageData
    ) {
      self.chunk = chunk
      self.byId = byId
    }

    public static let none = Fetcher(
      chunk: { _, _, _ in throw Transport.TransportError.notReady },
      byId: { _, _ in throw Transport.TransportError.notReady })
  }

  struct DecodeError: Error {}

  @ObservationIgnored public var fetcher: Fetcher
  @ObservationIgnored public var onFailure: (@MainActor (Failure) -> Void)?
  @ObservationIgnored public let memoryLimit: Int
  @ObservationIgnored private let disk: ChatImageDiskCache?

  @ObservationIgnored private var entries: [String: Entry] = [:]
  /// Attachments that came with their bytes: never fetched, never evicted.
  @ObservationIgnored private var seeded: [String: Image] = [:]
  /// What a transcript said about each image, so a viewer holding only an id finds its hash.
  @ObservationIgnored private var refs: [String: RemoteImageRef] = [:]
  @ObservationIgnored private var inflight: [String: Task<Void, Never>] = [:]
  @ObservationIgnored private var recency: [String] = []
  @ObservationIgnored private var sizes: [String: Int] = [:]
  @ObservationIgnored public private(set) var memoryBytes = 0

  public init(
    fetcher: Fetcher = .none, disk: ChatImageDiskCache? = nil, memoryLimit: Int = 64 * 1024 * 1024
  ) {
    self.fetcher = fetcher
    self.disk = disk
    self.memoryLimit = memoryLimit
  }

  nonisolated public static func isValidSha256(_ value: String) -> Bool {
    value.utf8.count == 64 && value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
  }

  /// Optimistic sends and queued messages carry their bytes and have no id on the host.
  public static func isLocallySeeded(imageId: String) -> Bool {
    imageId.contains(":img:")
  }

  private static func idKey(_ agentKey: String, _ imageId: String) -> String {
    "id:\(agentKey):\(imageId)"
  }

  private static func key(_ ref: RemoteImageRef, agentKey: String) -> String {
    if let sha = ref.sha256, isValidSha256(sha) { return sha }
    return idKey(agentKey, ref.imageId)
  }

  /// The ref a transcript gave for this id, or a bare one for an id alone.
  public func ref(agentKey: String, imageId: String) -> RemoteImageRef {
    refs[Self.idKey(agentKey, imageId)] ?? RemoteImageRef(imageId: imageId, mediaType: "image/png")
  }

  public func register(_ refs: [RemoteImageRef], agentKey: String) {
    for ref in refs where ref.sha256 != nil { self.refs[Self.idKey(agentKey, ref.imageId)] = ref }
  }

  public func entry(_ ref: RemoteImageRef, agentKey: String) -> Entry {
    let key = Self.key(ref, agentKey: agentKey)
    if let entry = entries[key] { return entry }
    let entry = Entry()
    entries[key] = entry
    return entry
  }

  /// The image if it's here: seeded, or loaded and still in memory.
  public func image(_ ref: RemoteImageRef, agentKey: String) -> Image? {
    if let image = seeded[Self.idKey(agentKey, ref.imageId)] { return image }
    if case .loaded(let image)? = entry(ref, agentKey: agentKey).state { return image }
    return nil
  }

  public func image(agentKey: String, imageId: String) -> Image? {
    image(ref(agentKey: agentKey, imageId: imageId), agentKey: agentKey)
  }

  public func seed(agentKey: String, imageId: String, image: Image) {
    seeded[Self.idKey(agentKey, imageId)] = image
    // A view already waiting on this id redraws.
    entry(RemoteImageRef(imageId: imageId, mediaType: image.mediaType), agentKey: agentKey).state = .loaded(image)
  }

  /// Start fetching unless it's here, already coming, or failed (only a Retry fetches a failed one again).
  public func request(_ ref: RemoteImageRef, agentKey: String, retry: Bool = false) {
    register([ref], agentKey: agentKey)
    guard seeded[Self.idKey(agentKey, ref.imageId)] == nil,
      !Self.isLocallySeeded(imageId: ref.imageId)
    else { return }
    let key = Self.key(ref, agentKey: agentKey)
    let entry = entry(ref, agentKey: agentKey)
    switch entry.state {
    case .loaded?:
      touch(key)
      return
    case .loading?:
      return
    case .failed? where !retry:
      return
    case .failed?, nil:
      break
    }
    guard inflight[key] == nil else { return }
    entry.state = .loading
    inflight[key] = Task { [weak self] in
      await self?.fetch(key: key, ref: ref, agentKey: agentKey, retry: retry)
    }
  }

  /// `request`, then wait for it to settle.
  public func load(_ ref: RemoteImageRef, agentKey: String, retry: Bool = false) async {
    request(ref, agentKey: agentKey, retry: retry)
    await inflight[Self.key(ref, agentKey: agentKey)]?.value
  }

  public func load(agentKey: String, imageId: String) async {
    await load(ref(agentKey: agentKey, imageId: imageId), agentKey: agentKey)
  }

  /// Shows a state without fetching, for gallery stories.
  public func preview(_ ref: RemoteImageRef, agentKey: String, state: State) {
    register([ref], agentKey: agentKey)
    entry(ref, agentKey: agentKey).state = state
  }

  /// Forget what's in memory, as when moving to another computer. The disk stays: it's keyed by content.
  public func reset() {
    for task in inflight.values { task.cancel() }
    inflight = [:]
    for entry in entries.values { entry.state = nil }
    entries = [:]
    seeded = [:]
    refs = [:]
    recency = []
    sizes = [:]
    memoryBytes = 0
  }

  private func fetch(key: String, ref: RemoteImageRef, agentKey: String, retry: Bool) async {
    defer { inflight[key] = nil }
    do {
      let image: Image
      if let sha = ref.sha256, Self.isValidSha256(sha) {
        image = try await fetchByHash(sha, ref: ref, agentKey: agentKey)
      } else {
        let raw = try await fetcher.byId(agentKey, ref.imageId)
        guard let data = Data(base64Encoded: raw.data), Self.isDecodable(data) else { throw DecodeError() }
        image = Image(data: data, mediaType: raw.mediaType)
      }
      store(key, image)
    } catch {
      // Cancelled by `reset`: the image belongs to a computer no longer shown.
      guard !Task.isCancelled else { return }
      entries[key]?.state = .failed
      if let reason = Self.reason(for: error) {
        onFailure?(Failure(reason: reason, retry: retry, bytes: ref.bytes))
      }
    }
  }

  private func fetchByHash(_ sha: String, ref: RemoteImageRef, agentKey: String) async throws -> Image {
    if let disk, let data = await disk.read(sha) {
      if Self.isDecodable(data) { return Image(data: data, mediaType: ref.mediaType) }
      await disk.remove(sha)
    }
    var data = Data()
    var mediaType = ref.mediaType
    var offset = 0
    while true {
      let chunk = try await fetcher.chunk(sha, agentKey, offset)
      guard chunk.offset == offset, let part = Data(base64Encoded: chunk.data) else { throw DecodeError() }
      data.append(part)
      offset += part.count
      mediaType = chunk.mediaType
      if offset >= chunk.bytes { break }
      // An empty chunk short of the end would loop forever.
      if part.isEmpty { throw DecodeError() }
    }
    guard Self.sha256(data) == sha, Self.isDecodable(data) else { throw DecodeError() }
    await disk?.write(sha, data)
    return Image(data: data, mediaType: mediaType)
  }

  private func store(_ key: String, _ image: Image) {
    if let old = sizes[key] { memoryBytes -= old }
    sizes[key] = image.data.count
    memoryBytes += image.data.count
    entries[key]?.state = .loaded(image)
    touch(key)
    // The newest always stays, however large.
    while memoryBytes > memoryLimit, recency.count > 1 {
      let oldest = recency.removeFirst()
      memoryBytes -= sizes.removeValue(forKey: oldest) ?? 0
      entries[oldest]?.state = nil
    }
  }

  private func touch(_ key: String) {
    recency.removeAll { $0 == key }
    recency.append(key)
  }

  nonisolated static func sha256(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }

  nonisolated static func isDecodable(_ data: Data) -> Bool {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return false }
    return CGImageSourceGetCount(source) > 0
  }

  /// nil for what the host refused: it counts those itself.
  nonisolated static func reason(for error: Error) -> FailureReason? {
    switch error {
    case let error as Transport.TransportError:
      switch error {
      case .timedOut: return .timeout
      case .notReady: return .connection
      case .gateway, .unsupported, .badIdentity: return nil
      }
    case is DecodeError, is DecodingError: return .decode
    case is CancellationError, is URLError: return .connection
    default: return nil
    }
  }

  nonisolated public static func sizeBucket(_ bytes: Int?) -> String {
    guard let bytes else { return "unknown" }
    switch bytes {
    case ..<1_000_000: return "under_1mb"
    case ..<5_000_000: return "1_5mb"
    default: return "over_5mb"
    }
  }
}
