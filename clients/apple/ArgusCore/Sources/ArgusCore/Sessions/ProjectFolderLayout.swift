import ArgusKit
import Foundation

/// One sidebar folder and the projects shown in it.
public struct ProjectFolderGroup: Identifiable, Hashable, Sendable {
  public let folder: RemoteProjectFolder
  public let projects: [RemoteProject]

  public var id: String { folder.id }
}

/// Projects as every sidebar draws them: the folders in the host's order, each
/// with its projects, then the projects in no folder. Projects keep the order
/// they're given in; one naming a folder nobody lists sits at the top level.
public struct ProjectFolderLayout: Hashable, Sendable {
  public let folders: [ProjectFolderGroup]
  public let loose: [RemoteProject]

  /// `hidesEmptyFolders` while a search or filter narrows the projects, so a
  /// folder with nothing matching drops out; otherwise an empty folder stays
  /// as somewhere to move projects to.
  public init(projects: [RemoteProject], folders: [RemoteProjectFolder], hidesEmptyFolders: Bool = false) {
    let known = Set(folders.map(\.id))
    let byFolder = Dictionary(grouping: projects.filter { $0.folderId.map(known.contains) ?? false }) {
      $0.folderId ?? ""
    }
    var seen = Set<String>()
    self.folders = folders.compactMap { folder in
      guard seen.insert(folder.id).inserted else { return nil }
      let members = byFolder[folder.id] ?? []
      if hidesEmptyFolders && members.isEmpty { return nil }
      return ProjectFolderGroup(folder: folder, projects: members)
    }
    loose = projects.filter { !($0.folderId.map(known.contains) ?? false) }
  }

  /// Every project in the order drawn.
  public var ordered: [RemoteProject] { folders.flatMap(\.projects) + loose }

  /// The projects drawn with the given folders folded shut left out.
  public func visible(collapsed: (String) -> Bool) -> [RemoteProject] {
    folders.filter { !collapsed($0.id) }.flatMap(\.projects) + loose
  }

  public var isEmpty: Bool { folders.isEmpty && loose.isEmpty }
}
