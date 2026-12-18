import XCTest

@testable import ArgusKit

final class ToolCallSummaryTests: XCTestCase {
  private func call(_ id: String, _ name: String, children: [RemoteToolCallChild]? = nil) -> RemoteToolCall {
    RemoteToolCall(
      id: id, name: name, input: [:], resultBlocks: [], children: children, status: .running)
  }

  func testPreviewKeepsTheNewestCallsAndCountsTheRest() {
    let children: [RemoteToolCallChild] =
      [.text("Looking around.")] + (1...8).map { .toolUse(call("c\($0)", "Read")) }
    let preview = ToolCallSummary.subagentPreview(call("a", "Agent", children: children))
    XCTAssertEqual(preview.calls.map(\.id), ["c4", "c5", "c6", "c7", "c8"])
    XCTAssertEqual(preview.earlier, 3)
  }

  func testPreviewOfASubagentWithNoCallsIsEmpty() {
    let preview = ToolCallSummary.subagentPreview(call("a", "Agent", children: [.text("Thinking.")]))
    XCTAssertTrue(preview.calls.isEmpty)
    XCTAssertEqual(preview.earlier, 0)
  }

  func testAnAgentCallGoesByItsSubagentType() {
    XCTAssertEqual(ToolCallSummary.label(name: "Agent", input: ["subagent_type": .string("Explore")]), "Explore")
    XCTAssertEqual(ToolCallSummary.label(name: "Agent", input: [:]), "Agent")
    XCTAssertEqual(ToolCallSummary.label(name: "Read", input: [:]), "Read")
  }

  func testAskTeammateIsNamedForTheTeammate() {
    var call = RemoteToolCall(
      id: "c1", name: ToolCallSummary.askTeammate,
      input: ["handle": .string("ci-fixer"), "message": .string("Is the iOS timeout the flaky one?")],
      resultBlocks: [], status: .running)
    XCTAssertEqual(ToolCallSummary.label(of: call), "Asking @ci-fixer…")
    call.status = .pending
    XCTAssertEqual(ToolCallSummary.label(of: call), "Asking @ci-fixer…", "waiting on permission is still asking")
    call.status = .done
    XCTAssertEqual(ToolCallSummary.label(of: call), "Asked @ci-fixer")
    XCTAssertEqual(ToolCallSummary.summary(name: call.name, input: call.input), "Is the iOS timeout the flaky one?")
  }

  func testAnAnsweredHandOffLinksItsConversation() {
    let call = RemoteToolCall(
      id: "c1", name: ToolCallSummary.askTeammate, input: ["handle": .string("ci-fixer")],
      resultBlocks: [.text("A stale simulator lock.\n\n[Conversation with @ci-fixer](argus://teammates/t-ci/threads/th1)")],
      status: .done)
    let conversation = ToolCallSummary.teammateConversation(of: call)
    XCTAssertEqual(conversation?.answer, "A stale simulator lock.")
    XCTAssertEqual(conversation?.link, "argus://teammates/t-ci/threads/th1")
    var other = call
    other.name = "Read"
    XCTAssertNil(ToolCallSummary.teammateConversation(of: other))
  }
}
