import ArgusCore
import ArgusKit
import SwiftUI

/// Folders dragged among folders. At every level subfolders stay above projects, so a folder
/// lands before or after a folder's header, into a folder (its header's middle, or among its
/// projects), or last at the top level on the top-level projects.
extension ProjectDrag {
  private static let folderPrefix = "argus-project-folder:"

  /// What a dragged folder carries; a repo root never starts like this.
  static func folderPayload(_ id: String) -> String { folderPrefix + id }

  static func folderId(of payload: String) -> String? {
    payload.hasPrefix(folderPrefix) ? String(payload.dropFirst(folderPrefix.count)) : nil
  }

  /// Where a folder goes: its parent (nil: the top level) and the sibling it goes before (nil: last).
  public struct FolderTarget: Hashable, Sendable {
    public let parent: String?
    public let before: String?
  }

  /// What `spot` means to a dragged folder: a project's header stands for the folder it's in.
  static func folderSpot(_ spot: Spot, in host: HostStore) -> Spot {
    guard case .before(let root) = spot else { return spot }
    let folder = host.projects.first { $0.repoRoot == root }?.folderId
    return folder.flatMap { id in host.projectFolders.contains { $0.id == id } ? .folder(id) : nil } ?? .topLevel
  }

  /// Where folder `id` dropped on `spot` goes; nil when it can't go there or wouldn't move.
  public static func folderTarget(
    moving id: String, onto spot: Spot, in host: HostStore, machines: [String: HostId]
  ) -> FolderTarget? {
    let folders = host.projectFolders
    let machine: (String) -> HostId? = { machines[$0] }
    let target: FolderTarget
    switch folderSpot(spot, in: host) {
    case .beforeFolder(let anchor):
      guard machine(anchor) == machine(id) else { return nil }
      target = FolderTarget(parent: ProjectFolderTree.parent(of: anchor, in: folders), before: anchor)
    case .afterFolder(let anchor):
      guard machine(anchor) == machine(id) else { return nil }
      let parent = ProjectFolderTree.parent(of: anchor, in: folders)
      let siblings = folders.filter {
        ProjectFolderTree.parent(of: $0.id, in: folders) == parent && machine($0.id) == machine(anchor) && $0.id != id
      }
      let next = siblings.firstIndex { $0.id == anchor }.flatMap { siblings.dropFirst($0 + 1).first?.id }
      target = FolderTarget(parent: parent, before: next)
    case .folder(let parent): target = FolderTarget(parent: parent, before: nil)
    case .topLevel: target = FolderTarget(parent: nil, before: nil)
    case .before: return nil
    }
    let moves = ProjectFolderReorder.changes(
      folders, moving: id, into: target.parent, before: target.before, machine: machine)
    return moves ? target : nil
  }

  /// Whether a folder hovers over `spot` (read as `folderSpot` reads it) and dropping it there moves it.
  public func folderLands(on spot: Spot, in host: HostStore, machines: [String: HostId]) -> Bool {
    guard let draggedFolder, let hovered, Self.folderSpot(hovered, in: host) == spot else { return false }
    return Self.folderTarget(moving: draggedFolder, onto: hovered, in: host, machines: machines) != nil
  }

  /// Whether the project or folder dragged would go into this folder: its highlight.
  public func landsInto(_ folder: String, in host: HostStore, machines: [String: HostId]) -> Bool {
    lands(on: .folder(folder), in: host.projects) || folderLands(on: .folder(folder), in: host, machines: machines)
  }
}

extension HostStore {
  /// Moves a dropped folder where `target` says, on its own machine.
  @MainActor
  func moveFolder(_ id: String, to target: ProjectDrag.FolderTarget, machines: [String: HostId]) {
    Task { await reorderProjectFolder(id: id, parent: target.parent, before: target.before) { machines[$0] } }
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

  /// A folder's header as a drop target. A dragged folder goes before it from the top edge,
  /// after it from the bottom edge (`allowsAfter`: off while its contents hang below it) and
  /// into it from the middle; the insertion line sits `lineOffset` beyond the edge. A project
  /// goes in last, if `accepts` takes its root.
  public func projectFolderHeaderDrop(
    _ folder: RemoteProjectFolder, enabled: Bool = true, allowsAfter: Bool = true, lineOffset: CGFloat = 0,
    accepts: @escaping (String) -> Bool = { _ in true }
  ) -> some View {
    modifier(
      ProjectFolderHeaderDrop(
        folder: folder, enabled: enabled, allowsAfter: allowsAfter, lineOffset: lineOffset, accepts: accepts))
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

private struct ProjectFolderHeaderDrop: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(HostStore.self) private var host
  @Environment(\.projectFolderHosts) private var folderHosts
  let folder: RemoteProjectFolder
  let enabled: Bool
  let allowsAfter: Bool
  let lineOffset: CGFloat
  let accepts: (String) -> Bool
  @State private var height: CGFloat = 0

  private var drag: ProjectDrag { injected ?? .shared }

  func body(content: Content) -> some View {
    let lands = { (spot: ProjectDrag.Spot) in drag.folderLands(on: spot, in: host, machines: folderHosts) }
    content
      .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
      .onDrop(
        of: [.text],
        delegate: FolderHeaderDropDelegate(
          folder: folder.id, height: height, allowsAfter: allowsAfter, enabled: enabled, accepts: accepts,
          drag: drag, host: host, machines: folderHosts)
      )
      .overlay(alignment: .top) {
        if lands(.beforeFolder(folder.id)) { ProjectInsertionLine().offset(y: lineOffset - 3) }
      }
      .overlay(alignment: .bottom) {
        if lands(.afterFolder(folder.id)) { ProjectInsertionLine().offset(y: 3 - lineOffset) }
      }
  }
}

/// Reads where on the header the pointer is, which plain drop destinations can't.
private struct FolderHeaderDropDelegate: DropDelegate {
  let folder: String
  let height: CGFloat
  let allowsAfter: Bool
  let enabled: Bool
  let accepts: (String) -> Bool
  let drag: ProjectDrag
  let host: HostStore
  let machines: [String: HostId]

  func validateDrop(info: DropInfo) -> Bool {
    enabled && (drag.dragged != nil || drag.draggedFolder != nil)
  }

  func dropEntered(info: DropInfo) { drag.hoverHeader(spot(at: info.location.y), of: folder) }

  func dropUpdated(info: DropInfo) -> DropProposal? {
    drag.hoverHeader(spot(at: info.location.y), of: folder)
    return DropProposal(operation: .move)
  }

  func dropExited(info: DropInfo) { drag.hoverHeader(nil, of: folder) }

  func performDrop(info: DropInfo) -> Bool {
    let spot = spot(at: info.location.y)
    defer { drag.end() }
    if let moving = drag.draggedFolder {
      guard let target = ProjectDrag.folderTarget(moving: moving, onto: spot, in: host, machines: machines) else {
        return false
      }
      host.moveFolder(moving, to: target, machines: machines)
      return true
    }
    guard let root = drag.dragged, accepts(root),
      ProjectReorder.changes(host.projects, moving: root, toFolder: folder, before: nil)
    else { return false }
    Task { await host.reorderProject(repoRoot: root, toFolder: folder, before: nil) }
    return true
  }

  /// A project goes in wherever it's dropped; a folder by the edge it's nearest.
  private func spot(at y: CGFloat) -> ProjectDrag.Spot {
    guard drag.draggedFolder != nil, height > 0 else { return .folder(folder) }
    if y < height * 0.3 { return .beforeFolder(folder) }
    if allowsAfter && y > height * 0.7 { return .afterFolder(folder) }
    return .folder(folder)
  }
}

extension View {
  /// The tint a folder's row wears while what's dragged would go into it.
  public func projectFolderIntoHighlight(_ folder: String, cornerRadius: CGFloat) -> some View {
    modifier(ProjectFolderIntoHighlight(folder: folder, cornerRadius: cornerRadius))
  }
}

private struct ProjectFolderIntoHighlight: ViewModifier {
  @Environment(\.projectDrag) private var injected
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.projectFolderHosts) private var folderHosts
  let folder: String
  let cornerRadius: CGFloat

  func body(content: Content) -> some View {
    content.background {
      if (injected ?? .shared).landsInto(folder, in: host, machines: folderHosts) {
        RoundedRectangle(cornerRadius: cornerRadius).fill(theme.accent.opacity(0.12)).padding(-4)
      }
    }
  }
}
