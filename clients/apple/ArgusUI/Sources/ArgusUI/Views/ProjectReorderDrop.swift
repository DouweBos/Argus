import ArgusCore
import ArgusKit
import SwiftUI

/// The project being dragged in a projects list and where it hovers. Set as the drag starts,
/// since a drop target only learns what it holds once it's dropped.
@MainActor @Observable
public final class ProjectDrag {
  /// One drag at a time; a gallery story injects its own through `projectDrag`.
  public static let shared = ProjectDrag()

  public enum Spot: Hashable, Sendable {
    /// Just before this project, in its folder.
    case before(String)
    /// Last in this folder.
    case folder(String)
    /// Last at the top level.
    case topLevel
  }

  public var dragged: String?
  /// A header's spot wins over the folder or list around it, whichever heard first.
  private var header: String?
  private var area: Spot?

  public init(dragged: String? = nil, hovering: Spot? = nil) {
    self.dragged = dragged
    if case .before(let root) = hovering { header = root } else { area = hovering }
  }

  func hover(_ spot: Spot, _ on: Bool) {
    if case .before(let root) = spot {
      if on { header = root } else if header == root { header = nil }
    } else if on {
      area = spot
    } else if area == spot {
      area = nil
    }
  }

  func end() {
    dragged = nil
    header = nil
    area = nil
  }

  /// Where a drop on `spot` puts a project: its folder, and the project it goes before.
  public static func target(of spot: Spot, in projects: [RemoteProject]) -> (folder: String?, before: String?) {
    switch spot {
    case .before(let root): (projects.first { $0.repoRoot == root }?.folderId, root)
    case .folder(let id): (id, nil)
    case .topLevel: (nil, nil)
    }
  }

  /// Whether a project of ours hovers over `spot` and dropping it there would move it.
  public func lands(on spot: Spot, in projects: [RemoteProject]) -> Bool {
    let hovered: Bool =
      switch spot {
      case .before(let root): header == root
      default: header == nil && area == spot
      }
    guard hovered, let dragged else { return false }
    let (folder, before) = Self.target(of: spot, in: projects)
    return ProjectReorder.changes(projects, moving: dragged, toFolder: folder, before: before)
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
  public func projectDropBefore(_ project: RemoteProject, enabled: Bool = true, lineOffset: CGFloat = 0) -> some View {
    modifier(ProjectDropBefore(project: project, enabled: enabled, lineOffset: lineOffset))
  }
}

private struct ProjectDragSource: ViewModifier {
  @Environment(\.projectDrag) private var injected
  let project: RemoteProject
  let enabled: Bool

  func body(content: Content) -> some View {
    if enabled {
      content.onDrag {
        (injected ?? .shared).dragged = project.repoRoot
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
  let spot: ProjectDrag.Spot
  let enabled: Bool
  let accepts: (String) -> Bool

  private var drag: ProjectDrag { injected ?? .shared }

  func body(content: Content) -> some View {
    if enabled {
      content.dropDestination(for: String.self) { roots, _ in
        drop(roots)
      } isTargeted: {
        drag.hover(spot, $0)
      }
    } else {
      content
    }
  }

  private func drop(_ roots: [String]) -> Bool {
    defer { drag.end() }
    let (folder, before) = ProjectDrag.target(of: spot, in: host.projects)
    let moves = roots.filter {
      accepts($0) && ProjectReorder.changes(host.projects, moving: $0, toFolder: folder, before: before)
    }
    guard !moves.isEmpty else { return false }
    Task {
      for root in moves { await host.reorderProject(repoRoot: root, toFolder: folder, before: before) }
    }
    return true
  }
}

private struct ProjectDropBefore: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(HostStore.self) private var host
  let project: RemoteProject
  let enabled: Bool
  let lineOffset: CGFloat

  func body(content: Content) -> some View {
    let spot = ProjectDrag.Spot.before(project.repoRoot)
    content
      .projectDropTarget(spot, enabled: enabled)
      .overlay(alignment: .top) {
        if (injected ?? .shared).lands(on: spot, in: host.projects) {
          ProjectInsertionLine().offset(y: lineOffset - 3)
        }
      }
  }
}
