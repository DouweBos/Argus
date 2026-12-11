import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct ProjectFolderReorderTests {
  private let folders = ["a", "b", "c"].map { RemoteProjectFolder(id: $0, name: $0.uppercased()) }

  private func order(_ list: [RemoteProjectFolder]?) -> [String] { (list ?? []).map(\.id) }

  @Test func goesJustBeforeItsAnchor() {
    #expect(order(ProjectFolderReorder.apply(folders, moving: "c", before: "a")) == ["c", "a", "b"])
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", before: "c")) == ["b", "a", "c"])
  }

  @Test func goesLastWithoutAnAnchor() {
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", before: nil)) == ["b", "c", "a"])
    // An anchor nobody lists puts it last, as the host does.
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", before: "gone")) == ["b", "c", "a"])
  }

  @Test func aDropThatChangesNothingIsNil() {
    #expect(ProjectFolderReorder.apply(folders, moving: "a", before: "b") == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "b", before: "b") == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "c", before: nil) == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "gone", before: nil) == nil)
    #expect(!ProjectFolderReorder.changes(folders, moving: "a", before: "b"))
  }

  @Test func staysOnItsOwnMachine() {
    let hosts = ["a": "local", "b": "mini", "c": "mini"]
    let machine: (String) -> HostId? = { hosts[$0] }
    #expect(ProjectFolderReorder.apply(folders, moving: "a", before: "b", machine: machine) == nil)
    #expect(order(ProjectFolderReorder.apply(folders, moving: "c", before: "b", machine: machine)) == ["a", "c", "b"])
    // Already this machine's last, with another machine's after it.
    #expect(ProjectFolderReorder.apply(folders, moving: "a", before: nil, machine: machine) == nil)
  }
}

@MainActor
struct HostStoreFolderReorderTests {
  @Test func movesOptimisticallyThenSends() async {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    backend.reply(.projectsList, #"{"projects":[],"folders":[{"id":"f","name":"F"},{"id":"g","name":"G"}]}"#)
    await store.refreshProjects()

    backend.reply(.projectsReorderFolder, #"{"accepted":true}"#)
    backend.hold(.projectsReorderFolder)
    let move = Task { await store.reorderProjectFolder(id: "g", before: "f") }
    #expect(await eventually { store.projectFolders.map(\.id) == ["g", "f"] })
    backend.reply(.projectsList, #"{"projects":[],"folders":[{"id":"g","name":"G"},{"id":"f","name":"F"}]}"#)
    backend.release(.projectsReorderFolder)
    await move.value

    let params = backend.params(.projectsReorderFolder)
    #expect(params?["folder_id"] as? String == "g")
    #expect(params?["before_folder_id"] as? String == "f")
    #expect(store.projectFolders.map(\.id) == ["g", "f"])

    // A drop that changes nothing sends nothing.
    await store.reorderProjectFolder(id: "g", before: "f")
    #expect(backend.count(.projectsReorderFolder) == 1)
  }
}
