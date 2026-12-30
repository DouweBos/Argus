import Foundation

/// Chat images on disk, one file per sha256, dropped least recently used first
/// once the folder passes `limit` bytes.
public actor ChatImageDiskCache {
  nonisolated public let directory: URL
  nonisolated public let limit: Int
  private var total: Int?

  public init(directory: URL, limit: Int = 256 * 1024 * 1024) {
    self.directory = directory
    self.limit = limit
  }

  /// The app's caches folder, which the system may clear when space runs low.
  public static func appDefault() -> ChatImageDiskCache? {
    guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    else { return nil }
    // Per bundle id: on the Mac the caches folder is shared by every app.
    let folder = caches.appendingPathComponent(Bundle.main.bundleIdentifier ?? "argus", isDirectory: true)
      .appendingPathComponent("chat-images", isDirectory: true)
    return ChatImageDiskCache(directory: folder)
  }

  private func url(_ sha256: String) -> URL? {
    // Only a well-formed hash is ever a file name, so no path can be smuggled in.
    guard ChatImageCache.isValidSha256(sha256) else { return nil }
    return directory.appendingPathComponent(sha256, isDirectory: false)
  }

  public func read(_ sha256: String) -> Data? {
    guard let url = url(sha256), let data = try? Data(contentsOf: url) else { return nil }
    try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
    return data
  }

  public func write(_ sha256: String, _ data: Data) {
    guard let url = url(sha256) else { return }
    let fm = FileManager.default
    try? fm.createDirectory(at: directory, withIntermediateDirectories: true)
    let existed = fm.fileExists(atPath: url.path)
    guard (try? data.write(to: url, options: .atomic)) != nil else { return }
    if !existed, let current = total { total = current + data.count }
    trim()
  }

  public func remove(_ sha256: String) {
    guard let url = url(sha256) else { return }
    try? FileManager.default.removeItem(at: url)
    total = nil
  }

  /// Bytes on disk now; scanned once, then kept up to date.
  public func size() -> Int {
    if let total { return total }
    let scanned = entries().reduce(0) { $0 + $1.size }
    total = scanned
    return scanned
  }

  private func entries() -> [(url: URL, size: Int, used: Date)] {
    let keys: [URLResourceKey] = [.fileSizeKey, .contentModificationDateKey]
    let urls =
      (try? FileManager.default.contentsOfDirectory(
        at: directory, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles])) ?? []
    return urls.compactMap { url in
      let values = try? url.resourceValues(forKeys: Set(keys))
      return (url, values?.fileSize ?? 0, values?.contentModificationDate ?? .distantPast)
    }
  }

  private func trim() {
    guard size() > limit else { return }
    var remaining = total ?? 0
    for entry in entries().sorted(by: { $0.used < $1.used }) where remaining > limit {
      try? FileManager.default.removeItem(at: entry.url)
      remaining -= entry.size
    }
    total = remaining
  }
}
