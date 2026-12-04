import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct SettingsChangeTests {
  @Test func readsAnUpdateSettingsResult() throws {
    let change = try #require(
      SettingsChange(
        resultText: #"{"change_id":"c1","scope":"app","deltas":[{"key":"theme","before":"dark","after":"light"},{"key":"notify_finished","after":false}]}"#
      ))
    #expect(change.id == "c1")
    #expect(change.scopeTitle == "Settings")
    #expect(
      change.rows == [
        .init(key: "theme", label: "Theme", before: "Dark", after: "Light"),
        .init(key: "notify_finished", label: "Notify finished", before: "Default", after: "Off"),
      ])
  }

  @Test func showsValuesAsWords() {
    #expect(SettingsChange.value(.number(14)) == "14")
    #expect(SettingsChange.value(.string("dbos/")) == "dbos/")
    #expect(SettingsChange.value(.string("default_app")) == "Default app")
    #expect(SettingsChange.value(.array([.string("a"), .string("b")])) == "2 items")
    #expect(SettingsChange.value(.object([:])) == "Custom")
  }

  @Test func ignoresAnythingElse() {
    #expect(SettingsChange(resultText: "Unknown app setting: nope.") == nil)
  }
}
