import ArgusKit
import CoreGraphics
import Foundation
import ImageIO

/// Images an agent shows in its own message by absolute path
/// (spec/components/transcript-image.md): kept in memory by agent and path
/// with the file's version, and checked again when shown again, so a file
/// that changed shows as it is now.
extension ChatImageCache {
  nonisolated private static let localPrefix = "local:"

  /// The viewer's id for a local image, so it pages across them like any other.
  nonisolated public static func localImageId(path: String) -> String { localPrefix + path }

  nonisolated public static func localPath(imageId: String) -> String? {
    imageId.hasPrefix(localPrefix) ? String(imageId.dropFirst(localPrefix.count)) : nil
  }

  nonisolated static func localKey(_ agentKey: String, _ path: String) -> String { "local:\(agentKey):\(path)" }
  nonisolated static func isLocalKey(_ key: String) -> Bool { key.hasPrefix("local:") }

  public func localEntry(agentKey: String, path: String) -> Entry {
    let key = Self.localKey(agentKey, path)
    if let entry = entries[key] { return entry }
    let entry = Entry()
    entries[key] = entry
    return entry
  }

  public func localImage(agentKey: String, path: String) -> Image? {
    if case .loaded(let image)? = localEntry(agentKey: agentKey, path: path).state { return image }
    return nil
  }

  /// The loaded image's size in pixels, for laying it out before drawing it.
  public func localImageSize(agentKey: String, path: String) -> CGSize? {
    guard localImage(agentKey: agentKey, path: path) != nil else { return nil }
    return localSizes[Self.localKey(agentKey, path)]
  }

  /// Fetch it unless it's here or coming. Shown again, a loaded or unavailable
  /// one is checked in the background, keeping what it shows until the answer.
  /// Only Retry fetches a failed one again.
  public func requestLocal(agentKey: String, path: String, retry: Bool = false) {
    let key = Self.localKey(agentKey, path)
    let entry = localEntry(agentKey: agentKey, path: path)
    guard inflight[key] == nil else { return }
    switch entry.state {
    case .loaded?, .unavailable?:
      if case .loaded? = entry.state { touch(key) }
      if let checked = localChecked[key], Date().timeIntervalSince(checked) < revalidateInterval { return }
    case .loading?:
      return
    case .failed? where !retry:
      return
    case .failed?, nil:
      set(entry, .loading)
    }
    inflight[key] = Task { [weak self] in
      await self?.fetchLocal(key: key, agentKey: agentKey, path: path, retry: retry)
    }
  }

  /// `requestLocal`, then wait for it to settle.
  public func loadLocal(agentKey: String, path: String, retry: Bool = false) async {
    requestLocal(agentKey: agentKey, path: path, retry: retry)
    await inflight[Self.localKey(agentKey, path)]?.value
  }

  /// Shows a state without fetching, for gallery stories.
  public func previewLocal(agentKey: String, path: String, state: State) {
    let key = Self.localKey(agentKey, path)
    // A fetch the view started before the story seeded it would overwrite it.
    inflight.removeValue(forKey: key)?.cancel()
    if case .loaded(let image) = state { localSizes[key] = Self.pixelSize(image.data) }
    localChecked[key] = .distantFuture
    set(localEntry(agentKey: agentKey, path: path), state)
  }

  private func set(_ entry: Entry, _ state: State?) {
    entry.state = state
    localRevision += 1
  }

  private struct ChangedMidway: Error {}

  private enum LocalOutcome {
    case unchanged
    case image(Image, version: String)
  }

  private func fetchLocal(key: String, agentKey: String, path: String, retry: Bool) async {
    // A cancelled fetch was already taken out, and may have been replaced.
    defer { if !Task.isCancelled { inflight[key] = nil } }
    let entry = localEntry(agentKey: agentKey, path: path)
    let held: String? = if case .loaded? = entry.state { localVersions[key] } else { nil }
    do {
      let outcome: LocalOutcome
      do {
        outcome = try await fetchLocalPieces(agentKey: agentKey, path: path, held: held)
      } catch is ChangedMidway {
        // The file changed between pieces: once more from the start.
        outcome = try await fetchLocalPieces(agentKey: agentKey, path: path, held: held)
      }
      localChecked[key] = Date()
      guard case .image(let image, let version) = outcome else { return }
      localVersions[key] = version
      localSizes[key] = Self.pixelSize(image.data)
      store(key, image)
      localRevision += 1
    } catch {
      guard !Task.isCancelled else { return }
      localChecked[key] = Date()
      if Self.isRefusal(error) {
        // As it is now: a file that's gone or no longer allowed isn't shown, even if it was.
        localVersions[key] = nil
        if case .loaded? = entry.state, let old = sizes.removeValue(forKey: key) {
          memoryBytes -= old
          recency.removeAll { $0 == key }
        }
        set(entry, .unavailable)
        return
      }
      // A background check that failed keeps what's on screen.
      guard entry.state == .loading else { return }
      set(entry, .failed)
      if let reason = Self.reason(for: error) {
        onFailure?(Failure(reason: reason, source: .agentMessage, retry: retry, bytes: nil))
      }
    }
  }

  private func fetchLocalPieces(agentKey: String, path: String, held: String?) async throws -> LocalOutcome {
    var data = Data()
    var mediaType = "image/png"
    var version: String?
    var offset = 0
    while true {
      let chunk: ArgusProtocol.LocalImageChunk
      do {
        chunk = try await fetcher.local(agentKey, path, offset, offset == 0 ? held : version)
      } catch let error as Transport.TransportError where offset > 0 && Self.isRefusal(error) {
        throw ChangedMidway()
      }
      if offset == 0, chunk.unchanged == true {
        guard held != nil, chunk.version == held else { throw DecodeError() }
        return .unchanged
      }
      guard chunk.offset == offset, let part = Data(base64Encoded: chunk.data) else { throw DecodeError() }
      if offset == 0 {
        version = chunk.version
      } else if chunk.version != version {
        throw DecodeError()
      }
      data.append(part)
      offset += part.count
      mediaType = chunk.mediaType
      if offset >= chunk.bytes { break }
      // An empty chunk short of the end would loop forever.
      if part.isEmpty { throw DecodeError() }
    }
    guard let version, Self.isDecodable(data) else { throw DecodeError() }
    return .image(Image(data: data, mediaType: mediaType), version: version)
  }

  /// The computer said no (or doesn't know the method): "Image not available", with no Retry.
  nonisolated static func isRefusal(_ error: Error) -> Bool {
    guard let error = error as? Transport.TransportError else { return false }
    switch error {
    case .gateway, .unsupported: return true
    case .notReady, .timedOut, .badIdentity: return false
    }
  }

  nonisolated static func pixelSize(_ data: Data) -> CGSize? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int
    else { return nil }
    let rotated = (properties[kCGImagePropertyOrientation] as? Int).map { $0 >= 5 } ?? false
    return rotated ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
  }
}
