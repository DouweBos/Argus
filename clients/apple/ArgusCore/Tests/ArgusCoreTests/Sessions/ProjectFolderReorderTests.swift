import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct ProjectFolderReorderTests {
  private let folders = ["a", "b", "c"].map { RemoteProjectFolder(id: $0, name: $0.uppercased()) }

  private func order(_ list: [RemoteProjectFolder]?) -> [String] { (list ?? []).map(\.id) }

  @Test func goesJustBeforeItsAnchor() {
    #expect(order(ProjectFolderReorder.apply(folders, moving: "c", into: nil, before: "a")) == ["c", "a", "b"])
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: "c")) == ["b", "a", "c"])
  }

  @Test func goesLastWithoutAnAnchor() {
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: nil)) == ["b", "c", "a"])
    // An anchor nobody lists puts it last, as the host does.
    #expect(order(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: "gone")) == ["b", "c", "a"])
  }

  @Test func aDropThatChangesNothingIsNil() {
    #expect(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: "b") == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "b", into: nil, before: "b") == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "c", into: nil, before: nil) == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "gone", into: nil, before: nil) == nil)
    #expect(!ProjectFolderReorder.changes(folders, moving: "a", into: nil, before: "b"))
  }

  @Test func staysOnItsOwnMachine() {
    let hosts = ["a": "local", "b": "mini", "c": "mini"]
    let machine: (String) -> HostId? = { hosts[$0] }
    #expect(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: "b", machine: machine) == nil)
    #expect(order(ProjectFolderReorder.apply(folders, moving: "c", into: nil, before: "b", machine: machine)) == ["a", "c", "b"])
    // Already this machine's last, with another machine's after it.
    #expect(ProjectFolderReorder.apply(folders, moving: "a", into: nil, before: nil, machine: machine) == nil)
  }
}

struct NestedFolderReorderTests {
  // a ⊃ b ⊃ c, and d on its own.
  private let folders = [
    RemoteProjectFolder(id: "a", name: "A"), RemoteProjectFolder(id: "b", name: "B", parentId: "a"),
    RemoteProjectFolder(id: "c", name: "C", parentId: "b"), RemoteProjectFolder(id: "d", name: "D"),
  ]

  private func shape(_ list: [RemoteProjectFolder]?) -> [String] {
    (list ?? []).map { "\($0.id)\($0.parentId.map { "<\($0)" } ?? "")" }
  }

  @Test func movesIntoAParentLastOrBeforeASibling() {
    #expect(shape(ProjectFolderReorder.apply(folders, moving: "d", into: "a", before: nil)) == ["a", "b<a", "c<b", "d<a"])
    #expect(shape(ProjectFolderReorder.apply(folders, moving: "d", into: "a", before: "b")) == ["a", "d<a", "b<a", "c<b"])
    // An anchor that isn't a sibling there puts it last.
    #expect(shape(ProjectFolderReorder.apply(folders, moving: "d", into: "b", before: "a")) == ["a", "b<a", "c<b", "d<b"])
    // Out to the top level.
    #expect(shape(ProjectFolderReorder.apply(folders, moving: "c", into: nil, before: "a")) == ["c", "a", "b<a", "d"])
  }

  @Test func refusesCyclesAndDepth() {
    #expect(ProjectFolderReorder.apply(folders, moving: "a", into: "a", before: nil) == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "a", into: "c", before: nil) == nil)
    // a is three deep, so inside a top-level folder it'd be four: allowed; inside c it'd be past it.
    #expect(ProjectFolderTree.canNest(folders, moving: "a", into: "d"))
    let deeper = folders + [RemoteProjectFolder(id: "e", name: "E", parentId: "d")]
    #expect(!ProjectFolderTree.canNest(deeper, moving: "a", into: "e"))
    #expect(ProjectFolderTree.canNest(deeper, moving: "c", into: "e"))
  }

  @Test func nothingChangesInPlace() {
    #expect(ProjectFolderReorder.apply(folders, moving: "c", into: "b", before: nil) == nil)
    #expect(ProjectFolderReorder.apply(folders, moving: "b", into: "a", before: nil) == nil)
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
    let move = Task { await store.reorderProjectFolder(id: "g", parent: nil, before: "f") }
    #expect(await eventually { store.projectFolders.map(\.id) == ["g", "f"] })
    backend.reply(.projectsList, #"{"projects":[],"folders":[{"id":"g","name":"G"},{"id":"f","name":"F"}]}"#)
    backend.release(.projectsReorderFolder)
    await move.value

    let params = backend.params(.projectsReorderFolder)
    #expect(params?["folder_id"] as? String == "g")
    #expect(params?["before_folder_id"] as? String == "f")
    #expect(params?.keys.contains("parent_id") == true)
    #expect(store.projectFolders.map(\.id) == ["g", "f"])

    // A drop that changes nothing sends nothing.
    await store.reorderProjectFolder(id: "g", parent: nil, before: "f")
    #expect(backend.count(.projectsReorderFolder) == 1)
  }

  @Test func aDeleteMovesContentsUpAtOnce() async {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    let list = #"{"projects":[{"repo_root":"/a","name":"a","folder_id":"in"}],"folders":[{"id":"top","name":"T"},{"id":"in","name":"I","parent_id":"top"},{"id":"deep","name":"D","parent_id":"in"}]}"#
    backend.reply(.projectsList, list)
    await store.refreshProjects()

    backend.reply(.projectsDeleteFolder, #"{"accepted":true}"#)
    backend.hold(.projectsDeleteFolder)
    let delete = Task { await store.deleteProjectFolder(id: "in") }
    #expect(await eventually { store.projectFolders.map(\.id) == ["top", "deep"] })
    #expect(store.projectFolders.last?.parentId == "top")
    #expect(store.projects.first?.folderId == "top")
    backend.release(.projectsDeleteFolder)
    await delete.value
  }

  @Test func createsInsideAParent() async {
    let store = HostStore()
    let backend = FakeBackend()
    await store.attach(backend)
    backend.reply(.projectsCreateFolder, #"{"folder":{"id":"new","name":"N","parent_id":"top"}}"#)
    backend.reply(.projectsList, #"{"projects":[],"folders":[]}"#)
    #expect(await store.createProjectFolder(name: "N", parent: "top") == "new")
    #expect(backend.params(.projectsCreateFolder)?["parent_id"] as? String == "top")
  }
}
