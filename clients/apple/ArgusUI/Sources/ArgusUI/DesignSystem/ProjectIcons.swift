import ArgusCore
import ArgusKit
import SwiftUI

/// The app icons the computer found for its projects, by repo root, which
/// `ProjectBadge` draws in place of the initials.
public struct ProjectIcons {
  var images: [String: Image] = [:]

  public init() {}

  public subscript(key: String) -> Image? { images[key] }
  public var isEmpty: Bool { images.isEmpty }
}

extension EnvironmentValues {
  @Entry public var projectIcons = ProjectIcons()
}

/// Decodes each project's icon once, and again only when the computer sends a
/// different one; a list that changed nothing hands back the icons it had.
@MainActor
public final class ProjectIconCache {
  private let decode: (String) -> Image?
  private var decoded: [String: (png: String, image: Image?)] = [:]
  private var icons = ProjectIcons()

  public init(decode: @escaping (String) -> Image? = ProjectIconCache.image(fromBase64:)) {
    self.decode = decode
  }

  public func icons(for projects: [RemoteProject]) -> ProjectIcons {
    var next: [String: (png: String, image: Image?)] = [:]
    for project in projects {
      guard let png = project.iconPng, !png.isEmpty else { continue }
      if let known = decoded[project.repoRoot], known.png == png {
        next[project.repoRoot] = known
      } else {
        next[project.repoRoot] = (png, decode(png))
      }
    }
    let unchanged =
      next.count == decoded.count && next.allSatisfy { decoded[$0.key]?.png == $0.value.png }
    decoded = next
    if !unchanged {
      var fresh = ProjectIcons()
      for (root, entry) in next { fresh.images[root] = entry.image }
      icons = fresh
    }
    return icons
  }

  /// A base64 PNG as an image; nil when it isn't one.
  public nonisolated static func image(fromBase64 base64: String) -> Image? {
    guard let data = Data(base64Encoded: base64), let image = PlatformImage(data: data) else { return nil }
    return Image(platformImage: image)
  }
}

extension View {
  /// Hands `ProjectBadge`s below the icons of the host's projects.
  public func projectIcons(from host: HostStore) -> some View {
    modifier(ProjectIconsFromHost(host: host))
  }
}

private struct ProjectIconsFromHost: ViewModifier {
  let host: HostStore
  @State private var cache = ProjectIconCache()

  func body(content: Content) -> some View {
    content.environment(\.projectIcons, cache.icons(for: host.projects))
  }
}
