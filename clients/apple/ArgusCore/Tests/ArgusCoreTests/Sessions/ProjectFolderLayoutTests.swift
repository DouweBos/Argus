import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct ProjectFolderLayoutTests {
  private func project(_ name: String, folder: String? = nil) -> RemoteProject {
    let folderJSON = folder.map { #", "folder_id": "\#($0)""# } ?? ""
    return try! JSONDecoder().decode(
      RemoteProject.self, from: Data(#"{"repo_root": "/r/\#(name)", "name": "\#(name)"\#(folderJSON)}"#.utf8))
  }

  private let folders = [RemoteProjectFolder(id: "b", name: "Clients"), RemoteProjectFolder(id: "a", name: "Tools")]

  @Test func foldersInTheirOrderThenTheRestInTheirs() {
    let layout = ProjectFolderLayout(
      projects: [project("one"), project("two", folder: "a"), project("three", folder: "b"), project("four", folder: "a")],
      folders: folders)
    #expect(layout.folders.map(\.folder.name) == ["Clients", "Tools"])
    #expect(layout.folders.map { $0.projects.map(\.name) } == [["three"], ["two", "four"]])
    #expect(layout.loose.map(\.name) == ["one"])
    #expect(layout.ordered.map(\.name) == ["three", "two", "four", "one"])
    let visible = layout.visible { $0 == "a" }.map(\.name)
    #expect(visible == ["three", "one"])
  }

  @Test func anUnknownFolderIsTheTopLevel() {
    let layout = ProjectFolderLayout(projects: [project("one", folder: "gone")], folders: folders)
    #expect(layout.loose.map(\.name) == ["one"])
    let empty = layout.folders.allSatisfy(\.projects.isEmpty)
    #expect(empty)
  }

  @Test func emptyFoldersStayUnlessNarrowed() {
    let projects = [project("one", folder: "a")]
    #expect(ProjectFolderLayout(projects: projects, folders: folders).folders.count == 2)
    #expect(ProjectFolderLayout(projects: projects, folders: folders, hidesEmptyFolders: true).folders.map(\.id) == ["a"])
    #expect(ProjectFolderLayout(projects: [], folders: []).isEmpty)
  }

  @Test func olderComputersSendNoFolders() throws {
    let decoded = try JSONDecoder().decode(RemoteProject.self, from: Data(#"{"repo_root":"/r","name":"r"}"#.utf8))
    #expect(decoded.folderId == nil)
    let layout = ProjectFolderLayout(projects: [decoded], folders: [])
    #expect(layout.folders.isEmpty)
    #expect(layout.loose == [decoded])
  }

  @Test func nestedFoldersComeBeforeTheirProjects() {
    let nested = [
      RemoteProjectFolder(id: "c", name: "Clients"), RemoteProjectFolder(id: "x", name: "Apple", parentId: "c"),
      RemoteProjectFolder(id: "w", name: "Watch", parentId: "x"), RemoteProjectFolder(id: "t", name: "Tools"),
    ]
    let projects = [project("site", folder: "c"), project("ios", folder: "x"), project("face", folder: "w"), project("one")]
    let layout = ProjectFolderLayout(projects: projects, folders: nested)
    #expect(layout.folders.map(\.id) == ["c", "t"])
    #expect(layout.folders[0].children.map(\.id) == ["x"])
    #expect(layout.folders[0].children[0].children.map(\.depth) == [2])
    #expect(layout.ordered.map(\.name) == ["face", "ios", "site", "one"])
    #expect(layout.visible { $0 == "x" }.map(\.name) == ["site", "one"])
    #expect(layout.allFolders.map(\.id) == ["c", "x", "w", "t"])
    let rows = layout.rows { $0 == "w" }.map(\.id)
    #expect(rows == ["folder:c", "folder:x", "folder:w", "project:/r/ios", "project:/r/site", "folder:t", "project:/r/one"])
    // A search keeps a folder whose match is deeper down.
    let narrowed = ProjectFolderLayout(projects: [project("face", folder: "w")], folders: nested, hidesEmptyFolders: true)
    #expect(narrowed.allFolders.map(\.id) == ["c", "x", "w"])
  }

  @Test func anUnknownParentOrACycleIsTheTopLevel() {
    let odd = [
      RemoteProjectFolder(id: "a", name: "A", parentId: "gone"), RemoteProjectFolder(id: "b", name: "B", parentId: "c"),
      RemoteProjectFolder(id: "c", name: "C", parentId: "b"),
    ]
    let layout = ProjectFolderLayout(projects: [], folders: odd)
    #expect(layout.folders.map(\.id) == ["a", "b", "c"])
  }
}
