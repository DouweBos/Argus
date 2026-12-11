import ArgusKit
import Foundation

/// One sidebar folder: its subfolders, then the projects directly in it.
public struct ProjectFolderGroup: Identifiable, Hashable, Sendable {
  public let folder: RemoteProjectFolder
  public let children: [ProjectFolderGroup]
  public let projects: [RemoteProject]
  /// 0 at the top level, 1 inside a top-level folder, and so on.
  public let depth: Int

  public var id: String { folder.id }

  /// Its projects and every subfolder's, in the order drawn.
  public var allProjects: [RemoteProject] { children.flatMap(\.allProjects) + projects }

  /// The projects drawn with the given folders folded shut left out, this one included.
  public func visible(collapsed: (String) -> Bool) -> [RemoteProject] {
    collapsed(id) ? [] : children.flatMap { $0.visible(collapsed: collapsed) } + projects
  }
}

/// Projects as every sidebar draws them: the folders in the host's order, each with its
/// subfolders then its projects, then the projects in no folder. Projects keep the order
/// they're given in; one naming a folder nobody lists sits at the top level, as does a folder
/// whose parent nobody lists or that sits in a cycle.
public struct ProjectFolderLayout: Hashable, Sendable {
  /// The top-level folders.
  public let folders: [ProjectFolderGroup]
  public let loose: [RemoteProject]

  /// `hidesEmptyFolders` while a search or filter narrows the projects, so a folder with
  /// nothing matching anywhere beneath it drops out; otherwise an empty folder stays as
  /// somewhere to move projects to.
  public init(projects: [RemoteProject], folders: [RemoteProjectFolder], hidesEmptyFolders: Bool = false) {
    var seen = Set<String>()
    let unique = folders.filter { seen.insert($0.id).inserted }
    let known = Set(unique.map(\.id))
    let byFolder = Dictionary(grouping: projects.filter { $0.folderId.map(known.contains) ?? false }) {
      $0.folderId ?? ""
    }
    let parents = Dictionary(uniqueKeysWithValues: unique.map { ($0.id, Self.rootedParent($0.id, in: unique, known: known)) })
    func groups(in parentId: String?, depth: Int) -> [ProjectFolderGroup] {
      unique.compactMap { folder in
        guard (parents[folder.id] ?? nil) == parentId else { return nil }
        let group = ProjectFolderGroup(
          folder: folder, children: groups(in: folder.id, depth: depth + 1),
          projects: byFolder[folder.id] ?? [], depth: depth)
        if hidesEmptyFolders && group.allProjects.isEmpty { return nil }
        return group
      }
    }
    self.folders = groups(in: nil, depth: 0)
    loose = projects.filter { !($0.folderId.map(known.contains) ?? false) }
  }

  /// The folder's parent, or nil when it's unknown or the chain above loops instead of reaching the top.
  private static func rootedParent(_ id: String, in folders: [RemoteProjectFolder], known: Set<String>) -> String? {
    guard let parent = folders.first(where: { $0.id == id })?.parentId, known.contains(parent) else { return nil }
    var seen: Set<String> = [id]
    var current: String? = parent
    while let next = current {
      guard seen.insert(next).inserted else { return nil }
      current = folders.first { $0.id == next }?.parentId.flatMap { known.contains($0) ? $0 : nil }
    }
    return parent
  }

  /// Every folder, depth first.
  public var allFolders: [ProjectFolderGroup] {
    func walk(_ groups: [ProjectFolderGroup]) -> [ProjectFolderGroup] { groups.flatMap { [$0] + walk($0.children) } }
    return walk(folders)
  }

  /// Every project in the order drawn.
  public var ordered: [RemoteProject] { folders.flatMap(\.allProjects) + loose }

  /// The projects drawn with the given folders folded shut left out.
  public func visible(collapsed: (String) -> Bool) -> [RemoteProject] {
    folders.flatMap { $0.visible(collapsed: collapsed) } + loose
  }

  /// One row of a flat list: a folder's header, or a project at its nesting level.
  public enum Row: Identifiable, Hashable, Sendable {
    case folder(ProjectFolderGroup)
    case project(RemoteProject, depth: Int)

    public var id: String {
      switch self {
      case .folder(let group): "folder:\(group.id)"
      case .project(let project, _): "project:\(project.repoRoot)"
      }
    }
  }

  /// The rows a flat list draws: each folder's header, and unless it's folded its subfolders,
  /// then its projects; then the top-level projects.
  public func rows(collapsed: (String) -> Bool) -> [Row] {
    func walk(_ group: ProjectFolderGroup) -> [Row] {
      guard !collapsed(group.id) else { return [.folder(group)] }
      return [.folder(group)] + group.children.flatMap(walk)
        + group.projects.map { .project($0, depth: group.depth + 1) }
    }
    return folders.flatMap(walk) + loose.map { .project($0, depth: 0) }
  }

  public var isEmpty: Bool { folders.isEmpty && loose.isEmpty }
}
