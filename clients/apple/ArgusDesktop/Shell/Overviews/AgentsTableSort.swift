import ArgusKit
import Foundation

/// The agents table's sort column and direction, stored as `"<column>:<asc|desc>"` so a
/// header click survives leaving `/agents` and relaunching. No stored sort means most
/// recent activity first, the table's order before any header was clicked.
struct AgentsTableSort: Equatable {
  static let preferenceKey = "agents.table.sort"

  enum Column: String, CaseIterable {
    case agent, status, branch, session, project

    /// The text columns sort by what they show. Status sorts by urgency instead, the
    /// default order's own ranking: what wants you, running, error, idle, stopped.
    fileprivate var textKeyPath: (KeyPath<AgentsOverview.Row, String> & Sendable)? {
      switch self {
      case .agent: \AgentsOverview.Row.agentName
      case .status: nil
      case .branch: \AgentsOverview.Row.branch
      case .session: \AgentsOverview.Row.sessionName
      case .project: \AgentsOverview.Row.projectName
      }
    }

    /// Matches the comparator its `TableColumn` builds, so the header shows the arrow.
    func comparator(_ order: SortOrder) -> KeyPathComparator<AgentsOverview.Row> {
      if let textKeyPath {
        return KeyPathComparator(textKeyPath, comparator: .localizedStandard, order: order)
      }
      return KeyPathComparator(\AgentsOverview.Row.statusRank, order: order)
    }
  }

  let column: Column
  let order: SortOrder

  init(column: Column, order: SortOrder) {
    self.column = column
    self.order = order
  }

  init?(preference: String) {
    let parts = preference.split(separator: ":", omittingEmptySubsequences: false)
    guard parts.count == 2, let column = Column(rawValue: String(parts[0])) else { return nil }
    switch parts[1] {
    case "asc": self.init(column: column, order: .forward)
    case "desc": self.init(column: column, order: .reverse)
    default: return nil
    }
  }

  /// The table hands back its whole sort order; only the column clicked last counts.
  init?(comparators: [KeyPathComparator<AgentsOverview.Row>]) {
    guard let first = comparators.first,
      let column = Column.allCases.first(where: { $0.comparator(.forward).keyPath == first.keyPath })
    else { return nil }
    self.init(column: column, order: first.order)
  }

  var preference: String { "\(column.rawValue):\(order == .forward ? "asc" : "desc")" }

  var comparators: [KeyPathComparator<AgentsOverview.Row>] { [column.comparator(order)] }
}
