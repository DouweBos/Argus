import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

@Suite("Stopped agent notice")
struct StoppedAgentNoticeTests {
  private func status(_ state: String, reason: String? = nil) -> RemoteAgentStatus {
    var json: [String: Any] = ["agent_id": "a", "session_id": "s", "status": state]
    json["stop_reason"] = reason
    return try! JSONDecoder().decode(RemoteAgentStatus.self, from: JSONSerialization.data(withJSONObject: json))
  }

  @Test("a running agent has nothing to say")
  func running() {
    #expect(StoppedAgentNotice.make(status("running"), canResume: true) == nil)
    #expect(StoppedAgentNotice.make(nil, canResume: true) == nil)
  }

  @Test("a full disk that can't resume still says to free up space")
  func diskFullCantResume() {
    let disk = StoppedAgentNotice.make(status("error", reason: "disk_full"), canResume: false)
    #expect(disk?.detail == StoppedAgentNotice.diskFullCantResumeDetail)
  }

  @Test("each reason names itself")
  func reasons() {
    let disk = StoppedAgentNotice.make(status("error", reason: "disk_full"), canResume: true)
    #expect(disk?.title == "The disk is full" && disk?.isDiskFull == true)
    #expect(StoppedAgentNotice.make(status("error", reason: "crashed"), canResume: true)?.detail
      == "Its process exited with an error.")
    #expect(StoppedAgentNotice.make(status("stopped", reason: "usage_limit"), canResume: true)?.title
      == "Usage limit reached")
  }

  @Test("no reason reads by status, without a detail")
  func noReason() {
    let errored = StoppedAgentNotice.make(status("error"), canResume: true)
    #expect(errored?.title == "The agent stopped with an error" && errored?.detail == nil)
    #expect(StoppedAgentNotice.make(status("stopped", reason: "meteor"), canResume: true)?.title == "The agent stopped")
  }

  @Test("one that can't resume says to start a new agent")
  func cantResume() {
    let notice = StoppedAgentNotice.make(status("error", reason: "crashed"), canResume: false)
    #expect(notice?.detail?.hasPrefix("It stopped before its conversation started") == true)
  }
}
