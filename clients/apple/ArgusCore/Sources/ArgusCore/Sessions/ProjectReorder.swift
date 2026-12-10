import ArgusKit
import Foundation

/// A project moved as the host's `projects.reorder` moves it, so a drop shows before the host answers.
public enum ProjectReorder {
  /// `projects` with `repoRoot` in `folderId` (nil: the top level), just before `before` when that is
  /// one of the folder's projects, else last. Nil when nothing visible changes, or `before` is on
  /// another machine: a folder and an order only span one host's projects.
  public static func apply(
    _ projects: [RemoteProject], moving repoRoot: String, toFolder folderId: String?, before: String?
  ) -> [RemoteProject]? {
    guard let index = projects.firstIndex(where: { $0.repoRoot == repoRoot }) else { return nil }
    let owner = machine(of: repoRoot)
    if let before, before == repoRoot || machine(of: before) != owner { return nil }
    var list = projects
    var moving = list.remove(at: index)
    let from = moving.folderId
    moving.folderId = folderId
    if let before, let anchor = list.firstIndex(where: { $0.repoRoot == before && $0.folderId == folderId }) {
      list.insert(moving, at: anchor)
    } else {
      list.append(moving)
    }
    // Other machines' projects are drawn apart, so only this host's order in the folder counts.
    func drawn(_ list: [RemoteProject]) -> [String] {
      list.filter { $0.folderId == folderId && machine(of: $0.repoRoot) == owner }.map(\.repoRoot)
    }
    return from == folderId && drawn(list) == drawn(projects) ? nil : list
  }

  /// Whether dropping there would move anything.
  public static func changes(
    _ projects: [RemoteProject], moving repoRoot: String, toFolder folderId: String?, before: String?
  ) -> Bool {
    apply(projects, moving: repoRoot, toFolder: folderId, before: before) != nil
  }

  private static func machine(of root: String) -> HostId? { HostScopedPath.split(root)?.host }
}
