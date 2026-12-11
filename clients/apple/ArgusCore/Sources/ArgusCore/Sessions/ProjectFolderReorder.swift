import ArgusKit
import Foundation

/// A folder moved as the host's `projects.reorder_folder` moves it, so a drop shows before the host answers.
public enum ProjectFolderReorder {
  /// `folders` with `id` in `parent` (nil: the top level), just before `before` when that is one of
  /// its siblings there, else last of them. Nil when nothing visible changes, or the move can't be
  /// made: `before` or `parent` on another machine (`machine` names a folder's host, nil: the only
  /// one), a cycle, or nesting past `ProjectFolderTree.maxDepth`.
  public static func apply(
    _ folders: [RemoteProjectFolder], moving id: String, into parent: String?, before: String?,
    machine: (String) -> HostId? = { _ in nil }
  ) -> [RemoteProjectFolder]? {
    guard let index = folders.firstIndex(where: { $0.id == id }),
      ProjectFolderTree.canNest(folders, moving: id, into: parent, machine: machine)
    else { return nil }
    let owner = machine(id)
    if let before, before == id || machine(before) != owner { return nil }
    func sibling(_ folder: RemoteProjectFolder) -> Bool {
      machine(folder.id) == owner && ProjectFolderTree.parent(of: folder.id, in: folders) == parent
    }
    var list = folders
    var moving = list.remove(at: index)
    let from = ProjectFolderTree.parent(of: id, in: folders)
    moving.parentId = parent
    if let before, let anchor = list.firstIndex(where: { $0.id == before && sibling($0) }) {
      list.insert(moving, at: anchor)
    } else {
      list.append(moving)
    }
    func drawn(_ list: [RemoteProjectFolder]) -> [String] { list.filter(sibling).map(\.id) }
    return from == parent && drawn(list) == drawn(folders) ? nil : list
  }

  /// Whether dropping there would move anything.
  public static func changes(
    _ folders: [RemoteProjectFolder], moving id: String, into parent: String?, before: String?,
    machine: (String) -> HostId? = { _ in nil }
  ) -> Bool {
    apply(folders, moving: id, into: parent, before: before, machine: machine) != nil
  }
}
