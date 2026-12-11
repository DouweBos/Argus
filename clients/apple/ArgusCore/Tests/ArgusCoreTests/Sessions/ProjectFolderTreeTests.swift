import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct ProjectFolderTreeTests {
  // Clients ⊃ Apple ⊃ Watch, then Tools.
  private let folders = [
    RemoteProjectFolder(id: "clients", name: "Clients"), RemoteProjectFolder(id: "tools", name: "Tools"),
    RemoteProjectFolder(id: "apple", name: "Apple", parentId: "clients"),
    RemoteProjectFolder(id: "watch", name: "Watch", parentId: "apple"),
  ]

  private func project(_ name: String, folder: String? = nil) -> RemoteProject {
    let folderJSON = folder.map { #", "folder_id": "\#($0)""# } ?? ""
    return try! JSONDecoder().decode(
      RemoteProject.self, from: Data(#"{"repo_root": "/r/\#(name)", "name": "\#(name)"\#(folderJSON)}"#.utf8))
  }

  @Test func depthHeightAndPaths() {
    #expect(ProjectFolderTree.depth(of: "watch", in: folders) == 3)
    #expect(ProjectFolderTree.height(of: "clients", in: folders) == 3)
    #expect(ProjectFolderTree.height(of: "tools", in: folders) == 1)
    #expect(ProjectFolderTree.descendants(of: "clients", in: folders) == ["apple", "watch"])
    #expect(ProjectFolderTree.path(of: "watch", in: folders) == "Clients / Apple / Watch")
    #expect(ProjectFolderTree.depthFirst(folders).map(\.id) == ["clients", "apple", "watch", "tools"])
  }

  @Test func newFoldersStopAtTheMaxDepth() {
    #expect(ProjectFolderTree.canCreate(in: "watch", folders: folders))
    let deepest = folders + [RemoteProjectFolder(id: "strap", name: "Strap", parentId: "watch")]
    #expect(!ProjectFolderTree.canCreate(in: "strap", folders: deepest))
    #expect(ProjectFolderTree.canCreate(in: nil, folders: deepest))
  }

  @Test func onlyOnItsOwnMachine() {
    let hosts = ["tools": "mini"]
    #expect(!ProjectFolderTree.canNest(folders, moving: "watch", into: "tools") { hosts[$0] })
    #expect(ProjectFolderTree.canNest(folders, moving: "watch", into: "tools"))
  }

  @Test func aDeleteMovesItsContentsUpInItsPlace() {
    let projects = [project("ios", folder: "apple"), project("site", folder: "clients")]
    let (left, moved) = ProjectFolderTree.deleting("apple", folders: folders, projects: projects)
    #expect(left.map(\.id) == ["clients", "tools", "watch"])
    #expect(left.first { $0.id == "watch" }?.parentId == "clients")
    #expect(moved.map(\.folderId) == ["clients", "clients"])
    // A top-level folder's go to the top level, its subfolders where it stood.
    let (top, loose) = ProjectFolderTree.deleting("clients", folders: folders, projects: projects)
    #expect(top.map(\.id) == ["apple", "tools", "watch"])
    #expect(top.first { $0.id == "apple" }?.parentId == nil)
    #expect(loose.map(\.folderId) == ["apple", nil])
  }
}
