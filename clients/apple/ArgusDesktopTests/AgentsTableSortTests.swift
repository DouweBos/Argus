import ArgusKit
import Foundation
import Testing

@testable import Argus

@Suite("Agents table sort")
struct AgentsTableSortTests {
  private let orders: [SortOrder] = [.forward, .reverse]

  @Test("survives being saved and read back, so a relaunch keeps the header's arrow")
  func preferenceRoundTrip() {
    for column in AgentsTableSort.Column.allCases {
      for order in orders {
        let sort = AgentsTableSort(column: column, order: order)
        #expect(AgentsTableSort(preference: sort.preference) == sort)
        #expect(AgentsTableSort(comparators: sort.comparators) == sort)
      }
    }
  }

  @Test("reads the comparators the table's columns build")
  func tableComparators() {
    let branch = KeyPathComparator(\AgentsOverview.Row.branch, comparator: .localizedStandard, order: .reverse)
    #expect(AgentsTableSort(comparators: [branch]) == AgentsTableSort(column: .branch, order: .reverse))
    let status = KeyPathComparator(\AgentsOverview.Row.statusRank)
    #expect(AgentsTableSort(comparators: [status]) == AgentsTableSort(column: .status, order: .forward))
    // The column clicked last leads.
    #expect(AgentsTableSort(comparators: [status, branch])?.column == .status)
    #expect(AgentsTableSort(comparators: []) == nil)
  }

  @Test("ignores a stored value it doesn't recognise", arguments: ["", "agent", "foo:asc", "agent:up", "agent:asc:x", ":asc"])
  func rejectsGarbage(_ stored: String) {
    #expect(AgentsTableSort(preference: stored) == nil)
  }

  @Test("Status sorts by urgency, with ties in their existing order")
  func statusByUrgency() {
    func row(_ id: String, _ status: String, awaiting: String? = nil) -> AgentsOverview.Row {
      let wait = awaiting.map { #","awaiting":"\#($0)""# } ?? ""
      let json = #"{"agent_id":"\#(id)","session_id":"s","status":"\#(status)"\#(wait)}"#
      let agent = try! JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
      return AgentsOverview.Row(agent: agent, session: nil, projectName: "")
    }
    let rows = [
      row("stopped", "stopped"), row("idle", "idle"), row("error", "error"),
      row("running-a", "running"), row("asks", "running", awaiting: "permission"), row("running-b", "running"),
    ]
    let up = rows.sorted(using: AgentsTableSort(column: .status, order: .forward).comparators).map(\.id)
    #expect(up == ["asks", "running-a", "running-b", "error", "idle", "stopped"])
    let down = rows.sorted(using: AgentsTableSort(column: .status, order: .reverse).comparators).map(\.id)
    #expect(down.first == "stopped")
    #expect(down.last == "asks")
  }
}
