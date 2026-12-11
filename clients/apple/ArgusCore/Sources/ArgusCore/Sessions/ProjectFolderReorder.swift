import ArgusKit
import Foundation

/// A folder moved as the host's `projects.reorder_folder` moves it, so a drop shows before the host answers.
public enum ProjectFolderReorder {
  /// `folders` with `id` just before `before` when that is one of its siblings, else last of them.
  /// Nil when nothing visible changes, or `before` is on another machine: `machine` names a
  /// folder's host (nil: the only one), and an order only spans one host's folders.
  public static func apply(
    _ folders: [RemoteProjectFolder], moving id: String, before: String?,
    machine: (String) -> HostId? = { _ in nil }
  ) -> [RemoteProjectFolder]? {
    guard let index = folders.firstIndex(where: { $0.id == id }) else { return nil }
    let owner = machine(id)
    if let before, before == id || machine(before) != owner { return nil }
    // Siblings share a machine; nested folders will also share a parent.
    func sibling(_ folder: RemoteProjectFolder) -> Bool { machine(folder.id) == owner }
    var list = folders
    let moving = list.remove(at: index)
    if let before, let anchor = list.firstIndex(where: { $0.id == before && sibling($0) }) {
      list.insert(moving, at: anchor)
    } else {
      list.append(moving)
    }
    func drawn(_ list: [RemoteProjectFolder]) -> [String] { list.filter(sibling).map(\.id) }
    return drawn(list) == drawn(folders) ? nil : list
  }

  /// Whether dropping there would move anything.
  public static func changes(
    _ folders: [RemoteProjectFolder], moving id: String, before: String?,
    machine: (String) -> HostId? = { _ in nil }
  ) -> Bool {
    apply(folders, moving: id, before: before, machine: machine) != nil
  }
}
