import ArgusCore
import Foundation
import Testing

@testable import Argus

/// `spec/shortcuts.md` carries the Mac catalog as a table, so the other platforms can be checked
/// against it without building the Mac app. `pnpm gen:shortcuts` rewrites it from here.
@MainActor
@Suite("Shortcut spec")
struct ShortcutSpecTests {
  static let start = "<!-- mac-catalog:start -->"
  static let end = "<!-- mac-catalog:end -->"

  /// This file sits at clients/apple/ArgusDesktopTests/, three levels under the repo.
  static let specURL = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .deletingLastPathComponent().appendingPathComponent("spec/shortcuts.md")

  static func table() -> String {
    var lines = ["| Id | Command | Area | Scope | Mac | Rebindable |", "| --- | --- | --- | --- | --- | --- |"]
    for command in ShortcutCommand.all {
      let key =
        command.sequence.isEmpty
        ? command.defaultChord?.display ?? "—" : command.sequence.map(\.display).joined(separator: " ")
      let cells = [
        "`\(command.id)`", command.title, command.area.title, command.scope.rawValue, cell(key),
        command.isFixed ? "No" : "Yes",
      ]
      lines.append("| " + cells.joined(separator: " | ") + " |")
    }
    return lines.joined(separator: "\n")
  }

  /// A backtick or a pipe would break the table cell.
  private static func cell(_ text: String) -> String {
    text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "`", with: "\\`")
      .replacingOccurrences(of: "|", with: "\\|")
  }

  @Test("spec/shortcuts.md lists the Mac catalog as it is")
  func specMatchesCatalog() throws {
    let text = try String(contentsOf: Self.specURL, encoding: .utf8)
    guard let open = text.range(of: Self.start), let close = text.range(of: Self.end) else {
      Issue.record("spec/shortcuts.md has no \(Self.start) … \(Self.end) block")
      return
    }
    let expected = "\n" + Self.table() + "\n"
    guard String(text[open.upperBound..<close.lowerBound]) != expected else { return }
    if ProcessInfo.processInfo.environment["ARGUS_UPDATE_SHORTCUT_SPEC"] == "1" {
      try text.replacingCharacters(in: open.upperBound..<close.lowerBound, with: expected)
        .write(to: Self.specURL, atomically: true, encoding: .utf8)
    } else {
      Issue.record("spec/shortcuts.md is out of date with the shortcut catalog: run pnpm gen:shortcuts")
    }
  }
}
