import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct ProjectReorderTests {
  private func project(_ root: String, folder: String? = nil) -> RemoteProject {
    let folderJSON = folder.map { #", "folder_id": "\#($0)""# } ?? ""
    return try! JSONDecoder().decode(
      RemoteProject.self, from: Data(#"{"repo_root": "\#(root)", "name": "\#(root)"\#(folderJSON)}"#.utf8))
  }

  private var projects: [RemoteProject] { [project("/a"), project("/b", folder: "f"), project("/c"), project("/d", folder: "f")] }

  private func order(_ list: [RemoteProject]?) -> [String] {
    (list ?? []).map { "\($0.repoRoot)\($0.folderId.map { "@\($0)" } ?? "")" }
  }

  @Test func goesJustBeforeItsAnchor() {
    #expect(order(ProjectReorder.apply(projects, moving: "/c", toFolder: nil, before: "/a")) == ["/c", "/a", "/b@f", "/d@f"])
    #expect(order(ProjectReorder.apply(projects, moving: "/d", toFolder: "f", before: "/b")) == ["/a", "/d@f", "/b@f", "/c"])
  }

  @Test func joinsTheAnchorsFolder() {
    #expect(order(ProjectReorder.apply(projects, moving: "/a", toFolder: "f", before: "/d")) == ["/b@f", "/c", "/a@f", "/d@f"])
    #expect(order(ProjectReorder.apply(projects, moving: "/b", toFolder: nil, before: "/c")) == ["/a", "/b", "/c", "/d@f"])
  }

  @Test func goesLastWithoutAnAnchorInTheFolder() {
    #expect(order(ProjectReorder.apply(projects, moving: "/a", toFolder: nil, before: nil)) == ["/b@f", "/c", "/d@f", "/a"])
    // `/a` isn't in f, so the host puts `/c` last there too.
    #expect(order(ProjectReorder.apply(projects, moving: "/c", toFolder: "f", before: "/a")) == ["/a", "/b@f", "/d@f", "/c@f"])
  }

  @Test func aDropThatChangesNothingIsNil() {
    #expect(ProjectReorder.apply(projects, moving: "/a", toFolder: nil, before: "/c") == nil)
    #expect(ProjectReorder.apply(projects, moving: "/a", toFolder: nil, before: "/a") == nil)
    // Last of its folder already, though not of the whole list.
    #expect(ProjectReorder.apply(projects, moving: "/d", toFolder: "f", before: nil) == nil)
    #expect(ProjectReorder.apply(projects, moving: "/gone", toFolder: nil, before: nil) == nil)
  }

  @Test func staysOnItsOwnMachine() {
    let merged = [project("/a"), project("argus-host://mini/x"), project("argus-host://mini/y")]
    #expect(ProjectReorder.apply(merged, moving: "/a", toFolder: nil, before: "argus-host://mini/x") == nil)
    let moved = ProjectReorder.apply(merged, moving: "argus-host://mini/y", toFolder: nil, before: "argus-host://mini/x")
    #expect(order(moved) == ["/a", "argus-host://mini/y", "argus-host://mini/x"])
    // Already this machine's last, with another machine's after it.
    #expect(ProjectReorder.apply(merged, moving: "/a", toFolder: nil, before: nil) == nil)
  }
}

@MainActor
struct HostStoreReorderTests {
  @Test func movesOptimisticallyThenSends() async {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    backend.reply(
      .projectsList,
      #"{"projects":[{"repo_root":"/a","name":"a"},{"repo_root":"/b","name":"b","folder_id":"f"}],"folders":[{"id":"f","name":"W"}]}"#)
    await store.refreshProjects()

    backend.reply(.projectsReorder, #"{"accepted":true}"#)
    backend.hold(.projectsReorder)
    let move = Task { await store.reorderProject(repoRoot: "/a", toFolder: "f", before: "/b") }
    #expect(await eventually { store.projects.map(\.repoRoot) == ["/a", "/b"] && store.projects[0].folderId == "f" })
    backend.reply(
      .projectsList,
      #"{"projects":[{"repo_root":"/a","name":"a","folder_id":"f"},{"repo_root":"/b","name":"b","folder_id":"f"}],"folders":[{"id":"f","name":"W"}]}"#)
    backend.release(.projectsReorder)
    await move.value

    let params = backend.params(.projectsReorder)
    #expect(params?["repo_root"] as? String == "/a")
    #expect(params?["folder_id"] as? String == "f")
    #expect(params?["before_repo_root"] as? String == "/b")
    #expect(store.projects.allSatisfy { $0.folderId == "f" })

    // A drop that changes nothing sends nothing.
    await store.reorderProject(repoRoot: "/a", toFolder: "f", before: "/b")
    #expect(backend.count(.projectsReorder) == 1)
  }
}
