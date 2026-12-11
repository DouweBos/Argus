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

struct CodePasteTests {
  private let finder = [URL(fileURLWithPath: "/Users/me/Desktop/logo.png")]

  private func clip(session: String = "s1", changeCount: Int = 7) -> CodeFileClipboard {
    CodeFileClipboard(sessionId: session, path: "src/a.ts", isFolder: false, cut: false, changeCount: changeCount)
  }

  @Test func theLatestCopyWins() {
    let own = clip()
    #expect(CodePaste.source(clip: own, sessionId: "s1", changeCount: 7) { finder } == .inApp(own))
    // Finder copied something since.
    #expect(CodePaste.source(clip: own, sessionId: "s1", changeCount: 8) { finder } == .external(finder))
    #expect(CodePaste.source(clip: own, sessionId: "s1", changeCount: 8) { [] } == nil)
    #expect(CodePaste.source(clip: nil, sessionId: "s1", changeCount: 8) { finder } == .external(finder))
    // Another session's copy put its file on the pasteboard: it pastes as an outside file.
    #expect(CodePaste.source(clip: clip(session: "s2"), sessionId: "s1", changeCount: 7) { finder } == .external(finder))
  }

  @Test func namesNeverOverwrite() {
    #expect(CodePaste.names([("a.png", false), ("src", true)], taken: ["b"]) == ["a.png", "src"])
    #expect(CodePaste.names([("a.png", false), ("src", true)], taken: ["a.png", "src"]) == ["a copy.png", "src copy"])
    #expect(CodePaste.names([("a.png", false), ("a.png", false)], taken: []) == ["a.png", "a copy.png"])
  }

  @Test func refusesGitAndItself() {
    #expect(CodePaste.refusal(into: ".git", names: ["x"]) == .intoGit)
    #expect(CodePaste.refusal(into: ".git/hooks", names: ["x"]) == .intoGit)
    #expect(CodePaste.refusal(into: "", names: [".git"]) == .intoGit)
    #expect(CodePaste.refusal(into: "src/.github", names: ["x"]) == nil)
    #expect(CodePaste.isInside("/w/src/lib", "/w/src"))
    #expect(CodePaste.isInside("/w/src", "/w/src"))
    #expect(!CodePaste.isInside("/w/src2", "/w/src"))
  }

  @Test func uploadsWalkFoldersAndSkipLinks() throws {
    let fm = FileManager.default
    let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? fm.removeItem(at: dir) }
    try fm.createDirectory(at: dir.appendingPathComponent("pkg/empty"), withIntermediateDirectories: true)
    try Data("hi".utf8).write(to: dir.appendingPathComponent("pkg/a.txt"))
    try fm.createSymbolicLink(atPath: dir.appendingPathComponent("pkg/link").path, withDestinationPath: "/etc")
    let uploads = try CodePaste.uploads(of: dir.appendingPathComponent("pkg"), as: "src/pkg")
    #expect(uploads.map(\.relativePath) == ["src/pkg", "src/pkg/a.txt", "src/pkg/empty"])
    #expect(uploads.map { $0.source == nil } == [true, false, true])
    #expect(uploads[1].size == 2)
  }

  @Test func refusesFilesTooLargeToUpload() throws {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).bin")
    defer { try? FileManager.default.removeItem(at: file) }
    FileManager.default.createFile(atPath: file.path, contents: nil)
    let handle = try FileHandle(forWritingTo: file)
    try handle.truncate(atOffset: UInt64(CodePaste.maxUpload + 1))
    try handle.close()
    #expect(throws: CodePasteError.tooLarge(file.lastPathComponent)) { try CodePaste.uploads(of: file, as: "big.bin") }
  }
}
