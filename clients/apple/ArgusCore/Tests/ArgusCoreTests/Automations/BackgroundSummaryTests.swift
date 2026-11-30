import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct BackgroundSummaryTests {
  private func automation(_ kind: String) throws -> RemoteAutomation {
    let json = """
      {"id":"\(UUID())","name":"A","description":"","enabled":true,"trigger_kind":"\(kind)","projects":[],"running":false}
      """
    return try JSONDecoder().decode(RemoteAutomation.self, from: Data(json.utf8))
  }

  @Test("the Background automations row counts what runs on a clock")
  func summary() throws {
    #expect(AutomationsStore.backgroundSummary([]) == "Playbooks on a clock, no teammate needed")
    #expect(AutomationsStore.backgroundSummary([try automation("schedule")]) == "1 on a schedule")
    #expect(AutomationsStore.backgroundSummary([try automation("manual")]) == "1 automation")
    #expect(
      AutomationsStore.backgroundSummary([try automation("schedule"), try automation("webhook"), try automation("manual")])
        == "3 automations, 1 on a schedule")
  }
}
