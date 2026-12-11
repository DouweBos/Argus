import ArgusKit
import Foundation

/// Folders inside folders, as the host nests them: what may go where, and what a delete leaves.
public enum ProjectFolderTree {
  /// Levels of folders, the top level being 1; the host's `PROJECT_FOLDER_MAX_DEPTH` (projectFolders.ts).
  public static let maxDepth = 4

  /// The folder's parent, when that is a folder the list has; nil at the top level.
  public static func parent(of id: String, in folders: [RemoteProjectFolder]) -> String? {
    guard let parent = folders.first(where: { $0.id == id })?.parentId,
      folders.contains(where: { $0.id == parent })
    else { return nil }
    return parent
  }

  /// Its chain of ancestors, nearest first; a cycle stops where it repeats.
  public static func ancestors(of id: String, in folders: [RemoteProjectFolder]) -> [String] {
    var chain: [String] = []
    var seen: Set<String> = [id]
    var current = id
    while let parent = parent(of: current, in: folders), seen.insert(parent).inserted {
      chain.append(parent)
      current = parent
    }
    return chain
  }

  /// 1 for a top-level folder.
  public static func depth(of id: String, in folders: [RemoteProjectFolder]) -> Int {
    ancestors(of: id, in: folders).count + 1
  }

  /// Every folder beneath it, at any level.
  public static func descendants(of id: String, in folders: [RemoteProjectFolder]) -> Set<String> {
    var found: Set<String> = []
    var frontier = [id]
    while let next = frontier.popLast() {
      for child in folders where child.parentId == next && child.id != id && found.insert(child.id).inserted {
        frontier.append(child.id)
      }
    }
    return found
  }

  /// Levels from it down to its deepest subfolder: 1 without subfolders.
  public static func height(of id: String, in folders: [RemoteProjectFolder]) -> Int {
    let below = descendants(of: id, in: folders)
    let deepest = below.map { ancestors(of: $0, in: folders).prefix { $0 != id }.count + 1 }.max() ?? 0
    return deepest + 1
  }

  /// Whether `id` may sit in `parent` (nil: the top level): not in itself or beneath itself,
  /// on its own machine, and no deeper than `maxDepth` with everything under it.
  public static func canNest(
    _ folders: [RemoteProjectFolder], moving id: String, into parent: String?,
    machine: (String) -> HostId? = { _ in nil }
  ) -> Bool {
    guard folders.contains(where: { $0.id == id }) else { return false }
    guard let parent else { return height(of: id, in: folders) <= maxDepth }
    guard parent != id, folders.contains(where: { $0.id == parent }), machine(parent) == machine(id),
      !descendants(of: id, in: folders).contains(parent)
    else { return false }
    return depth(of: parent, in: folders) + height(of: id, in: folders) <= maxDepth
  }

  /// Whether a new folder fits inside `parent` (nil: the top level).
  public static func canCreate(in parent: String?, folders: [RemoteProjectFolder]) -> Bool {
    parent.map { depth(of: $0, in: folders) < maxDepth } ?? true
  }

  /// Its name after its ancestors', for a flat menu: "Clients / Apple".
  public static func path(of id: String, in folders: [RemoteProjectFolder]) -> String {
    let names = ([id] + ancestors(of: id, in: folders)).reversed().compactMap { id in
      folders.first { $0.id == id }?.name
    }
    return names.joined(separator: " / ")
  }

  /// Every folder as the sidebar draws them: each followed by its subfolders.
  public static func depthFirst(_ folders: [RemoteProjectFolder]) -> [RemoteProjectFolder] {
    var out: [RemoteProjectFolder] = []
    var seen: Set<String> = []
    func visit(_ parent: String?) {
      for folder in folders where self.parent(of: folder.id, in: folders) == parent && seen.insert(folder.id).inserted {
        out.append(folder)
        visit(folder.id)
      }
    }
    visit(nil)
    // Folders caught in a cycle never hang off the top level; keep them reachable anyway.
    out += folders.filter { !seen.contains($0.id) }
    return out
  }

  /// The lists once `id` is deleted, as the host leaves them: its subfolders take its place among
  /// its siblings and its projects move up to its parent.
  public static func deleting(
    _ id: String, folders: [RemoteProjectFolder], projects: [RemoteProject]
  ) -> (folders: [RemoteProjectFolder], projects: [RemoteProject]) {
    guard let index = folders.firstIndex(where: { $0.id == id }) else { return (folders, projects) }
    let parent = folders[index].parentId
    var children = folders.filter { $0.parentId == id && $0.id != id }
    for child in children.indices { children[child].parentId = parent }
    var rest = folders.filter { $0.parentId != id || $0.id == id }
    let at = rest.firstIndex { $0.id == id } ?? rest.endIndex
    rest.replaceSubrange(at..<min(at + 1, rest.endIndex), with: children)
    let moved = projects.map { project in
      var project = project
      if project.folderId == id { project.folderId = parent }
      return project
    }
    return (rest, moved)
  }
}
