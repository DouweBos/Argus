import ArgusCore
import ArgusKit
import SwiftUI

/// The project or folder being dragged in a projects list and where it hovers. Set as the drag
/// starts, since a drop target only learns what it holds once it's dropped.
@MainActor @Observable
public final class ProjectDrag {
  /// One drag at a time; a gallery story injects its own through `projectDrag`.
  public static let shared = ProjectDrag()

  public enum Spot: Hashable, Sendable {
    /// Just before this project, in its folder.
    case before(String)
    /// A folder's header: a folder goes just before it, a project into it, last.
    case beforeFolder(String)
    /// Last in this folder.
    case folder(String)
    /// Last at the top level.
    case topLevel
  }

  /// The project's root, while one is dragged.
  public var dragged: String?
  /// The folder's id, while one is dragged.
  public var draggedFolder: String?
  /// A header's spot wins over the folder or list around it, whichever heard first.
  private var header: Spot?
  private var area: Spot?

  public init(dragged: String? = nil, draggedFolder: String? = nil, hovering: Spot? = nil) {
    self.dragged = dragged
    self.draggedFolder = draggedFolder
    if hovering?.isHeader == true { header = hovering } else { area = hovering }
  }

  /// Where a drop would go now.
  var hovered: Spot? { header ?? area }

  func hover(_ spot: Spot, _ on: Bool) {
    if spot.isHeader {
      if on { header = spot } else if header == spot { header = nil }
    } else if on {
      area = spot
    } else if area == spot {
      area = nil
    }
  }

  func end() {
    dragged = nil
    draggedFolder = nil
    header = nil
    area = nil
  }

  /// Where a drop on `spot` puts a project: its folder, and the project it goes before.
  public static func target(of spot: Spot, in projects: [RemoteProject]) -> (folder: String?, before: String?) {
    switch spot {
    case .before(let root): (projects.first { $0.repoRoot == root }?.folderId, root)
    case .folder(let id), .beforeFolder(let id): (id, nil)
    case .topLevel: (nil, nil)
    }
  }

  /// Whether a project of ours hovers over `spot` and dropping it there would move it.
  public func lands(on spot: Spot, in projects: [RemoteProject]) -> Bool {
    // A project dropped on a folder's header goes into it.
    let projectSpot: Spot? = if case .beforeFolder(let id) = hovered { .folder(id) } else { hovered }
    guard projectSpot == spot, let dragged else { return false }
    let (folder, before) = Self.target(of: spot, in: projects)
    return ProjectReorder.changes(projects, moving: dragged, toFolder: folder, before: before)
  }
}

extension ProjectDrag.Spot {
  var isHeader: Bool {
    switch self {
    case .before, .beforeFolder: true
    case .folder, .topLevel: false
    }
  }
}

extension EnvironmentValues {
  /// A gallery story's drag; nil uses `ProjectDrag.shared`.
  @Entry public var projectDrag: ProjectDrag?
}

/// Where a dragged project will land: a line with a ring at its leading end.
public struct ProjectInsertionLine: View {
  @Environment(\.theme) private var theme

  public init() {}

  public var body: some View {
    HStack(spacing: 0) {
      Circle()
        .strokeBorder(theme.accent, lineWidth: 1.5)
        .frame(width: 6, height: 6)
      Rectangle()
        .fill(theme.accent)
        .frame(height: 2)
    }
    .frame(height: 6)
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

extension View {
  /// Drags the project's root, marking it as the one moving.
  public func projectDragSource(_ project: RemoteProject, enabled: Bool = true) -> some View {
    modifier(ProjectDragSource(project: project, enabled: enabled))
  }

  /// Takes a dragged project at `spot`, telling the drag while one hovers. `accepts` turns away
  /// roots that can't go there (another machine's folder).
  public func projectDropTarget(
    _ spot: ProjectDrag.Spot, enabled: Bool = true, accepts: @escaping (String) -> Bool = { _ in true }
  ) -> some View {
    modifier(ProjectDropTarget(spot: spot, enabled: enabled, accepts: accepts))
  }

  /// A drop target just before the project, with the insertion line `offset` above its top edge.
  /// `foldersEnd` on the first top-level project: a folder dropped on any of them goes last, there.
  public func projectDropBefore(
    _ project: RemoteProject, enabled: Bool = true, lineOffset: CGFloat = 0, foldersEnd: Bool = false
  ) -> some View {
    modifier(ProjectDropBefore(project: project, enabled: enabled, lineOffset: lineOffset, foldersEnd: foldersEnd))
  }
}

private struct ProjectDragSource: ViewModifier {
  @Environment(\.projectDrag) private var injected
  let project: RemoteProject
  let enabled: Bool

  func body(content: Content) -> some View {
    if enabled {
      content.onDrag {
        let drag = injected ?? .shared
        drag.dragged = project.repoRoot
        drag.draggedFolder = nil
        return NSItemProvider(object: project.repoRoot as NSString)
      } preview: {
        Label(project.name, systemImage: Icon.folder).padding(6)
      }
    } else {
      content
    }
  }
}

private struct ProjectDropTarget: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(HostStore.self) private var host
  @Environment(\.projectFolderHosts) private var folderHosts
  let spot: ProjectDrag.Spot
  let enabled: Bool
  let accepts: (String) -> Bool

  private var drag: ProjectDrag { injected ?? .shared }

  func body(content: Content) -> some View {
    if enabled {
      content.dropDestination(for: String.self) { payloads, _ in
        drop(payloads)
      } isTargeted: {
        drag.hover(spot, $0)
      }
    } else {
      content
    }
  }

  private func drop(_ payloads: [String]) -> Bool {
    defer { drag.end() }
    let folders = payloads.compactMap(ProjectDrag.folderId(of:))
    if !folders.isEmpty { return drop(folders: folders) }
    let (folder, before) = ProjectDrag.target(of: spot, in: host.projects)
    let moves = payloads.filter {
      accepts($0) && ProjectReorder.changes(host.projects, moving: $0, toFolder: folder, before: before)
    }
    guard !moves.isEmpty else { return false }
    Task {
      for root in moves { await host.reorderProject(repoRoot: root, toFolder: folder, before: before) }
    }
    return true
  }

  private func drop(folders ids: [String]) -> Bool {
    let machines = folderHosts
    guard let target = ProjectDrag.folderSpot(spot, in: host.projects, folders: host.projectFolders) else {
      return false
    }
    let before = target.folderAnchor
    let moves = ids.filter {
      ProjectFolderReorder.changes(host.projectFolders, moving: $0, before: before) { machines[$0] }
    }
    guard !moves.isEmpty else { return false }
    Task {
      for id in moves { await host.reorderProjectFolder(id: id, before: before) { machines[$0] } }
    }
    return true
  }
}

private struct ProjectDropBefore: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(HostStore.self) private var host
  @Environment(\.projectFolderHosts) private var folderHosts
  let project: RemoteProject
  let enabled: Bool
  let lineOffset: CGFloat
  let foldersEnd: Bool

  func body(content: Content) -> some View {
    let spot = ProjectDrag.Spot.before(project.repoRoot)
    let drag = injected ?? .shared
    content
      .projectDropTarget(spot, enabled: enabled)
      .overlay(alignment: .top) {
        if drag.lands(on: spot, in: host.projects)
          || (foldersEnd && drag.folderLands(on: .topLevel, in: host, machines: folderHosts))
        {
          ProjectInsertionLine().offset(y: lineOffset - 3)
        }
      }
  }
}
