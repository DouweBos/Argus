import Foundation
import Testing

@testable import ArgusKit

@Suite("Agent stop reason")
struct AgentStopReasonTests {
  private func decode(_ extra: String) throws -> RemoteAgentStatus {
    let json = #"{"agent_id":"a","session_id":"s","status":"error"\#(extra)}"#
    return try JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
  }

  @Test func readsTheReason() throws {
    #expect(try decode(#","stop_reason":"disk_full""#).stopReason == .diskFull)
    #expect(try decode(#","stop_reason":"usage_limit""#).stopReason == .usageLimit)
  }

  @Test func olderHostsSendNone() throws {
    #expect(try decode("").stopReason == nil)
  }

  @Test func aNewerReasonStillDecodes() throws {
    #expect(try decode(#","stop_reason":"meteor""#).stopReason == .unknown)
  }
}
