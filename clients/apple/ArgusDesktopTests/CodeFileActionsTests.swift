import Foundation
import Testing

@testable import Argus

struct CodeFileNamesTests {
  @Test(arguments: [
    ("Button.tsx", false, [], "Button copy.tsx"),
    ("Button.tsx", false, ["Button copy.tsx"], "Button copy 2.tsx"),
    ("Button.tsx", false, ["Button copy.tsx", "Button copy 2.tsx"], "Button copy 3.tsx"),
    ("a.test.ts", false, [], "a.test copy.ts"),
    (".env", false, [], ".env copy"),
    ("Makefile", false, [], "Makefile copy"),
    ("v1.2", true, [], "v1.2 copy"),
    ("src", true, ["src copy"], "src copy 2"),
  ] as [(String, Bool, [String], String)])
  func duplicateNames(name: String, isFolder: Bool, taken: [String], expected: String) {
    #expect(CodeFileNames.duplicate(of: name, isFolder: isFolder, taken: Set(taken)) == expected)
  }

  @Test func validation() {
    #expect(CodeFileNames.validate("  ", allowsSubfolders: true) == .empty)
    #expect(CodeFileNames.validate(" new.ts ", allowsSubfolders: false) == .valid("new.ts"))
    #expect(CodeFileNames.validate("lib/new.ts", allowsSubfolders: true) == .valid("lib/new.ts"))
    for bad in ["lib/new.ts", "/abs", "a//b", "..", "../up", ".git"] {
      guard case .invalid = CodeFileNames.validate(bad, allowsSubfolders: bad != "lib/new.ts") else {
        Issue.record("\(bad) should be refused")
        continue
      }
    }
  }

  @Test func paths() {
    #expect(CodeFileNames.parent(of: "a/b/c.ts") == "a/b")
    #expect(CodeFileNames.parent(of: "c.ts") == "")
    #expect(CodeFileNames.join("", "c.ts") == "c.ts")
    #expect(CodeFileNames.moved("src/a.ts", from: "src", to: "lib") == "lib/a.ts")
    #expect(CodeFileNames.moved("srcs/a.ts", from: "src", to: "lib") == nil)
    #expect(CodeFileNames.moved("src", from: "src", to: "lib") == "lib")
  }
}

struct CodeTabListMoveTests {
  @Test func tabsFollowAFolderRenameInPlace() {
    var tabs = CodeTabList()
    tabs.open("README.md", preview: false)
    tabs.open("src/a.ts", preview: false)
    tabs.open("src/deep/b.ts", preview: true)
    tabs.open("srcs/c.ts", preview: false)
    let moved = tabs.move(from: "src", to: "lib")
    #expect(moved.map(\.new) == ["lib/a.ts", "lib/deep/b.ts"])
    #expect(tabs.paths == ["README.md", "lib/a.ts", "lib/deep/b.ts", "srcs/c.ts"])
    #expect(tabs.previewPath == "lib/deep/b.ts")
  }

  @Test func tabsUnderADeletedFolder() {
    var tabs = CodeTabList()
    for path in ["src/a.ts", "srcs/b.ts", "src/c/d.ts"] { tabs.open(path, preview: false) }
    #expect(tabs.paths(under: "src") == ["src/a.ts", "src/c/d.ts"])
  }
}

struct CodeTreeFoldersTests {
  @Test func emptyFoldersShowBesideListedFiles() {
    let tree = CodeTreeNode.tree(["src/a.ts"], folders: ["src/empty", "docs"])
    #expect(tree.map(\.name) == ["docs", "src"])
    #expect(tree.first?.children == [])
    #expect(tree.last?.children?.map(\.path) == ["src/empty", "src/a.ts"])
  }
}
