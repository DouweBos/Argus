import ArgusCore
import ArgusKit
import SwiftUI

/// Folders dragged among folders: they stay above the top-level projects, so a folder lands
/// just before another folder's header, or last on the top-level projects.
extension ProjectDrag {
  private static let folderPrefix = "argus-project-folder:"

  /// What a dragged folder carries; a repo root never starts like this.
  static func folderPayload(_ id: String) -> String { folderPrefix + id }

  static func folderId(of payload: String) -> String? {
    payload.hasPrefix(folderPrefix) ? String(payload.dropFirst(folderPrefix.count)) : nil
  }

  /// Where a folder dropped on `spot` goes: `.beforeFolder`, or `.topLevel` for last. Nil among a
  /// folder's projects, where folders never go.
  public static func folderSpot(
    _ spot: Spot, in projects: [RemoteProject], folders: [RemoteProjectFolder]
  ) -> Spot? {
    switch spot {
    case .beforeFolder, .topLevel: spot
    case .folder: nil
    case .before(let root):
      // Only a top-level project: one naming a folder nobody lists is drawn there too.
      projects.first { $0.repoRoot == root }.flatMap { project in
        project.folderId.map { id in folders.contains { $0.id == id } } ?? false ? nil : .topLevel
      }
    }
  }

  /// Whether a folder hovers where `spot` puts it (see `folderSpot`) and dropping it would move it.
  public func folderLands(on spot: Spot, in host: HostStore, machines: [String: HostId]) -> Bool {
    guard let draggedFolder, let hovered,
      Self.folderSpot(hovered, in: host.projects, folders: host.projectFolders) == spot
    else { return false }
    return ProjectFolderReorder.changes(host.projectFolders, moving: draggedFolder, before: spot.folderAnchor) {
      machines[$0]
    }
  }
}

extension ProjectDrag.Spot {
  /// The folder a dragged folder goes just before; nil: last.
  var folderAnchor: String? {
    if case .beforeFolder(let id) = self { id } else { nil }
  }
}

extension EnvironmentValues {
  /// Each folder's machine, so a folder only moves among its own host's; empty with one host.
  @Entry public var projectFolderHosts: [String: HostId] = [:]
}

extension View {
  /// Drags the folder's id, marking it as the one moving.
  public func projectFolderDragSource(_ folder: RemoteProjectFolder, enabled: Bool = true) -> some View {
    modifier(ProjectFolderDragSource(folder: folder, enabled: enabled))
  }

  /// A folder's header: a folder dropped on it goes just before it, with the insertion line
  /// `lineOffset` above its top edge; a project goes in last, if `accepts` takes its root.
  public func projectFolderDropBefore(
    _ folder: RemoteProjectFolder, enabled: Bool = true, lineOffset: CGFloat = 0,
    accepts: @escaping (String) -> Bool = { _ in true }
  ) -> some View {
    modifier(ProjectFolderDropBefore(folder: folder, enabled: enabled, lineOffset: lineOffset, accepts: accepts))
  }
}

private struct ProjectFolderDragSource: ViewModifier {
  @Environment(\.projectDrag) private var injected
  let folder: RemoteProjectFolder
  let enabled: Bool

  func body(content: Content) -> some View {
    if enabled {
      content.onDrag {
        let drag = injected ?? .shared
        drag.draggedFolder = folder.id
        drag.dragged = nil
        return NSItemProvider(object: ProjectDrag.folderPayload(folder.id) as NSString)
      } preview: {
        Label(folder.name, systemImage: ProjectFolderLook.symbol(for: folder, open: false)).padding(6)
      }
    } else {
      content
    }
  }
}

private struct ProjectFolderDropBefore: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(HostStore.self) private var host
  @Environment(\.projectFolderHosts) private var folderHosts
  let folder: RemoteProjectFolder
  let enabled: Bool
  let lineOffset: CGFloat
  let accepts: (String) -> Bool

  func body(content: Content) -> some View {
    let spot = ProjectDrag.Spot.beforeFolder(folder.id)
    content
      .projectDropTarget(spot, enabled: enabled, accepts: accepts)
      .overlay(alignment: .top) {
        if (injected ?? .shared).folderLands(on: spot, in: host, machines: folderHosts) {
          ProjectInsertionLine().offset(y: lineOffset - 3)
        }
      }
  }
}
