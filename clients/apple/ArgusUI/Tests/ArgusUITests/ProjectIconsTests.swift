import ArgusKit
import Foundation
import SwiftUI
import Testing

@testable import ArgusUI

@Suite("Project icons")
@MainActor
struct ProjectIconsTests {
  /// A 2px red PNG.
  private let png = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACAQMAAABIeJ9nAAAAA1BMVEX/AAAZ4gk3AAAADElEQVQI12NgYGAAAAAEAAEnNCcKAAAAAElFTkSuQmCC"

  private func projects(_ icons: [String: String?]) throws -> [RemoteProject] {
    let list = icons.map { root, icon -> [String: Any] in
      var project: [String: Any] = ["repo_root": root, "name": root]
      if let icon { project["icon_png"] = icon }
      return project
    }
    return try JSONDecoder().decode([RemoteProject].self, from: JSONSerialization.data(withJSONObject: list))
  }

  @Test("a project's icon is found by its repo root")
  func found() throws {
    let icons = ProjectIconCache().icons(for: try projects(["/a": png, "/b": nil]))
    #expect(icons["/a"] != nil)
    #expect(icons["/b"] == nil)
  }

  @Test("an icon that isn't a PNG leaves the initials")
  func undecodable() throws {
    let icons = ProjectIconCache().icons(for: try projects(["/a": "not base64", "/b": "aGVsbG8="]))
    #expect(icons.isEmpty)
  }

  @Test("each icon is decoded once, and again when the computer sends a new one")
  func decodesOnce() throws {
    var decodes: [String] = []
    let cache = ProjectIconCache { decodes.append($0); return Image(systemName: "star") }
    _ = cache.icons(for: try projects(["/a": "one", "/b": "two"]))
    _ = cache.icons(for: try projects(["/a": "one", "/b": "two"]))
    #expect(decodes.sorted() == ["one", "two"])

    let icons = cache.icons(for: try projects(["/a": "three"]))
    #expect(decodes.sorted() == ["one", "three", "two"])
    #expect(icons["/a"] != nil)
    #expect(icons["/b"] == nil)
  }
}
