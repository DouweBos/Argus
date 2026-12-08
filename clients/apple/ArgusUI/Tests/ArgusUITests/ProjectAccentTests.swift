import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@Suite struct ProjectAccentTests {
  /// Indices the desktop app's `projectAccent` gives the same paths.
  @Test func matchesTheDesktopPalette() {
    #expect(ProjectAccent.index(for: "/Users/douwe/Work/Houwert/Projects/Argus") == 4)
    #expect(ProjectAccent.index(for: "/Users/me/Work/Acme/mobile-app") == 1)
    #expect(ProjectAccent.index(for: "/tmp/é") == 3)
    #expect(ProjectAccent.index(for: "") == 0)
  }

  @MainActor @Test func aPickedColourBeatsTheHash() {
    let owner = NSObjectStub()
    let path = "/Users/me/Work/Acme/mobile-app"
    #expect(ProjectAccent.key(for: path) == .violet)
    let json = #"[{"repo_root":"/Users/me/Work/Acme/mobile-app","name":"mobile-app","color":"green"}]"#
    let picked = try! JSONDecoder().decode([RemoteProject].self, from: Data(json.utf8))
    ProjectColors.shared.publish(picked, from: owner)
    #expect(ProjectAccent.key(for: path) == .green)
    ProjectColors.shared.publish([], from: owner)
    #expect(ProjectAccent.key(for: path) == .violet)
  }

  @Test func unknownKeysReadAsBlue() {
    #expect(ProjectAccent.color(.init(rawValue: "mauve"), scheme: .dark) == ProjectAccent.color(.blue, scheme: .dark))
    #expect(ProjectFolderLook.symbol(.init(rawValue: "rocket")) == nil)
  }
}

private final class NSObjectStub {}
