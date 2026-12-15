import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct AssistantChangeSummaryTests {
  private func toolCall(_ name: String, _ text: String, status: String = "done") -> RemoteToolCall {
    let raw: [String: Any] = [
      "id": "c", "name": name, "input": [String: Any](), "status": status,
      "result_blocks": [["type": "text", "text": text]],
    ]
    let data = try! JSONSerialization.data(withJSONObject: raw)
    return try! JSONDecoder().decode(RemoteToolCall.self, from: data)
  }

  @Test func readsAnOldShapeSettingsResult() throws {
    let change = try #require(
      AssistantChangeSummary(
        resultText: #"{"change_id":"c1","scope":"app","deltas":[{"key":"theme","before":"dark","after":"light"},{"key":"notify_finished","after":false}]}"#
      ))
    #expect(change.id == "c1")
    #expect(change.kind == .setting)
    #expect(change.action == .update)
    #expect(change.undoable)
    #expect(change.subject == nil)
    #expect(change.title == "Settings")
    #expect(
      change.rows == [
        .init(key: "theme", label: "Theme", before: "Dark", after: "Light"),
        .init(key: "notify_finished", label: "Notify finished", before: "Default", after: "Off"),
      ])
  }

  @Test func readsAnAutomationChange() throws {
    let change = try #require(
      AssistantChangeSummary(
        resultText: #"{"change_id":"a1","kind":"automation","action":"disable","subject":"Nightly triage","scope":null,"repo_root":null,"undoable":true,"deltas":[{"key":"enabled","before":true,"after":false}]}"#
      ))
    #expect(change.kind == .automation)
    #expect(change.title == "Paused automation")
    #expect(change.subject == "Nightly triage")
    #expect(change.undoable)
    #expect(change.rows == [.init(key: "enabled", label: "Enabled", before: "On", after: "Off")])
  }

  @Test func readsATeammateChangeWithoutBefore() throws {
    let change = try #require(
      AssistantChangeSummary(
        resultText: #"{"change_id":"t1","kind":"teammate","action":"add_job","subject":"Release captain","undoable":true,"deltas":[{"key":"schedule","after":"Weekdays at 09:00"},{"key":"projects","after":"argus"}]}"#
      ))
    #expect(change.title == "Added a job")
    #expect(
      change.rows == [
        .init(key: "schedule", label: "Schedule", before: nil, after: "Weekdays at 09:00"),
        .init(key: "projects", label: "Projects", before: nil, after: "argus"),
      ])
  }

  @Test func readsATeammateSelfChangeLine() throws {
    let call = toolCall(
      "mcp__argus__follow",
      ##"{"change_id":"f1","kind":"teammate","action":"follow","subject":"Feedback watcher","scope":null,"repo_root":null,"deltas":[{"key":"following","after":"#checkout-feedback until 29 Dec"}],"line":"Now following #checkout-feedback until 29 Dec","undoable":true}"##
    )
    let change = try #require(AssistantChangeSummary(call: call))
    #expect(change.line == "Now following #checkout-feedback until 29 Dec")
    #expect(change.action == .follow)
    #expect(change.title == "Followed")
    #expect(change.undoable)

    let blank = try #require(
      AssistantChangeSummary(
        resultText: #"{"change_id":"u1","kind":"teammate","action":"unfollow","line":" ","deltas":[]}"#))
    #expect(blank.line == nil)
    #expect(blank.title == "Stopped following")
  }

  @Test func readsANonUndoableRun() throws {
    let change = try #require(
      AssistantChangeSummary(
        resultText: #"{"change_id":"r1","kind":"automation","action":"run","subject":"Dependency bumps","undoable":false,"deltas":[]}"#
      ))
    #expect(change.title == "Started a run")
    #expect(!change.undoable)
    #expect(change.rows.isEmpty)
  }

  @Test func readsAChangeFromAnyArgusTool() throws {
    let text = #"{"change_id":"m1","kind":"automation","action":"move","subject":"Nightly triage","undoable":true,"deltas":[{"key":"teammate","after":"Release captain"}]}"#
    let call = toolCall("mcp__argus__move_automation_to_teammate", text)
    #expect(AssistantChangeSummary(call: call)?.title == "Moved to a teammate")
    #expect(ToolGroups.isAssistantChange(call))
    #expect(AssistantChangeSummary(call: toolCall("mcp__other__move", text)) == nil)
    #expect(AssistantChangeSummary(call: toolCall("mcp__argus__move_automation_to_teammate", text, status: "running")) == nil)
  }

  @Test func confirmationPromptIsNotAChange() {
    let text = "Deleting \"Nightly triage\" can't be undone from here. Ask the user to confirm, then call again with confirm: true."
    let call = toolCall("mcp__argus__delete_automation", text)
    #expect(AssistantChangeSummary(call: call) == nil)
    #expect(!ToolGroups.isAssistantChange(call))
    #expect(AssistantChangeSummary(resultText: #"{"confirm":true,"deltas":[]}"#) == nil)
  }

  @Test func showsValuesAsWords() {
    #expect(AssistantChangeSummary.value(.number(14)) == "14")
    #expect(AssistantChangeSummary.value(.string("dbos/")) == "dbos/")
    #expect(AssistantChangeSummary.value(.string("default_app")) == "Default app")
    #expect(AssistantChangeSummary.value(.array([.string("a"), .string("b")])) == "2 items")
    #expect(AssistantChangeSummary.value(.object([:])) == "Custom")
  }

  @Test func ignoresAnythingElse() {
    #expect(AssistantChangeSummary(resultText: "Unknown app setting: nope.") == nil)
  }
}
